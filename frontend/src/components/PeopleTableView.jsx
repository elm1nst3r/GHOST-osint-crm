// File: frontend/src/components/PeopleTableView.jsx
// Table view for people with inline editing, quick-add, and bulk operations

import { useState, useRef, useMemo } from 'react';
import { connectionCount } from '../utils/connectionView';
import { useTranslation } from 'react-i18next';
import Papa from 'papaparse';
import {
  Save, X, Edit2, Trash2, Eye, Plus, Upload, Download,
  UserPlus, Link as LinkIcon, Check, AlertCircle, ArrowUp, ArrowDown, ArrowUpDown
} from 'lucide-react';
import { peopleAPI } from '../utils/api';
import { PERSON_CATEGORIES, PERSON_STATUSES } from '../utils/constants';
import { optionLabel, translateOptions } from '../utils/optionLabels';
import { useModelOptions } from '../utils/useModelOptions';
import BulkRelationshipTool from './BulkRelationshipTool';
import { formatPersonName } from '../utils/personName';
import { useProject } from '../contexts/ProjectContext';
import DeceasedBadge from './DeceasedBadge';
import { entryId } from '../utils/entryId';
import { formatDate } from '../utils/format';
import { sortPeople, nextSort } from '../utils/sortPeople';

const BULK_DELETE_MAX = 500; // the API's limit per request

const PeopleTableView = ({
  people,
  fetchPeople,
  setEditingPerson,
  setSelectedPersonForDetail
}) => {
  const { t } = useTranslation();
  const { activeProjectId } = useProject();
  // From Settings → Data Model, falling back to the constants (issue #67)
  const categoryOptions = useModelOptions('person_category', PERSON_CATEGORIES);
  const statusOptions = useModelOptions('person_status', PERSON_STATUSES);
  const personCategories = translateOptions(t, 'person_category', categoryOptions);
  const personStatuses = translateOptions(t, 'person_status', statusOptions);
  const [editingRow, setEditingRow] = useState(null);
  const [editData, setEditData] = useState({});
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [quickAddData, setQuickAddData] = useState({
    firstName: '',
    lastName: '',
    category: 'Person of Interest',
    status: 'Open',
    caseName: ''
  });
  const [bulkImportMode, setBulkImportMode] = useState(false);
  const [bulkData, setBulkData] = useState('');
  const [selectedRows, setSelectedRows] = useState(new Set());
  const [showBulkRelationships, setShowBulkRelationships] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [sort, setSort] = useState(null); // { key, dir } or null: newest first, as loaded
  const fileInputRef = useRef(null);

  const getFullName = (person) => formatPersonName(person);

  // Connected people in either direction (#112), from the API's
  // connections + incoming_connections, not just the people on this page.
  const getRelationshipCount = (personId) => connectionCount(people.find(p => p.id === personId));

  const sortedPeople = useMemo(() => sortPeople(people, sort, {
    category: (p) => optionLabel(t, 'person_category', p.category),
    status: (p) => optionLabel(t, 'person_status', p.status),
  }), [people, sort, t]);

  // Rows a filter hides don't count as selected: they must not be deleted
  // unseen.
  const selectedIds = people.filter(p => selectedRows.has(p.id)).map(p => p.id);
  const allSelected = people.length > 0 && selectedIds.length === people.length;

  // Start editing a row
  const handleEdit = (person) => {
    setEditingRow(person.id);
    setEditData({
      firstName: person.first_name || '',
      lastName: person.last_name || '',
      category: person.category || '',
      status: person.status || '',
      caseName: person.case_name || '',
      notes: person.notes || ''
    });
  };

  // Save edited row
  const handleSave = async (personId) => {
    try {
      const person = people.find(p => p.id === personId);

      await peopleAPI.update(personId, {
        firstName: editData.firstName,
        lastName: editData.lastName,
        category: editData.category,
        status: editData.status,
        caseName: editData.caseName,
        notes: editData.notes,
        // Preserve existing data
        aliases: person.aliases || [],
        dateOfBirth: person.date_of_birth,
        crmStatus: person.crm_status,
        profilePictureUrl: person.profile_picture_url,
        osintData: person.osint_data || [],
        attachments: person.attachments || [],
        connections: person.connections || [],
        locations: person.locations || [],
        custom_fields: person.custom_fields || {}
      });

      setEditingRow(null);
      setEditData({});
      fetchPeople();
    } catch (error) {
      console.error('Error updating person:', error);
      alert(t('peopleTableView.errorUpdatePerson'));
    }
  };

  // Cancel editing
  const handleCancel = () => {
    setEditingRow(null);
    setEditData({});
  };

  // Quick add new person
  const handleQuickAdd = async () => {
    if (!quickAddData.firstName.trim()) {
      alert(t('peopleTableView.errorFirstNameRequired'));
      return;
    }
    if (!activeProjectId) {
      alert(t('peopleTableView.errorNoActiveProject'));
      return;
    }

    try {
      await peopleAPI.create({
        firstName: quickAddData.firstName,
        lastName: quickAddData.lastName,
        category: quickAddData.category,
        status: quickAddData.status,
        caseName: quickAddData.caseName,
        aliases: [],
        osintData: [],
        attachments: [],
        connections: [],
        locations: [],
        custom_fields: {},
        project_id: activeProjectId,
      });

      setQuickAddData({
        firstName: '',
        lastName: '',
        category: 'Person of Interest',
        status: 'Open',
        caseName: ''
      });
      setShowQuickAdd(false);
      fetchPeople();
    } catch (error) {
      console.error('Error creating person:', error);
      alert(t('caseManagement.errorCreatePerson'));
    }
  };

  // Delete person
  const handleDelete = async (id) => {
    if (window.confirm(t('peopleList.confirmDeletePerson'))) {
      try {
        await peopleAPI.delete(id);
        fetchPeople();
      } catch (error) {
        console.error('Error deleting person:', error);
        alert(t('peopleList.errorDeletePerson'));
      }
    }
  };

  // Delete the selected people
  const deleteSelected = async () => {
    if (!window.confirm(t('peopleTableView.confirmDeleteSelected', { count: selectedIds.length }))) return;
    setDeleting(true);
    try {
      for (let i = 0; i < selectedIds.length; i += BULK_DELETE_MAX) {
        await peopleAPI.bulkDelete(selectedIds.slice(i, i + BULK_DELETE_MAX));
      }
      setSelectedRows(new Set());
    } catch (error) {
      console.error('Error deleting people:', error);
      alert(t('peopleTableView.errorDeleteSelected', { message: error.message }));
    }
    setDeleting(false);
    fetchPeople();
  };

  // Toggle row selection
  const toggleRowSelection = (personId) => {
    const newSelection = new Set(selectedRows);
    if (newSelection.has(personId)) {
      newSelection.delete(personId);
    } else {
      newSelection.add(personId);
    }
    setSelectedRows(newSelection);
  };

  // Select all rows
  const selectAll = () => {
    setSelectedRows(allSelected ? new Set() : new Set(people.map(p => p.id)));
  };

  // Handle CSV import
  const handleCSVImport = (event) => {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      setBulkData(e.target.result);
      setBulkImportMode(true);
    };
    reader.readAsText(file);
  };

  // Process bulk CSV data
  const processBulkImport = async () => {
    const { data: rows, errors: parseErrors } = Papa.parse(bulkData.trim(), {
      header: true,
      skipEmptyLines: true,
      transformHeader: h => h.trim().toLowerCase(),
    });

    if (rows.length === 0) {
      alert(t('peopleTableView.csvMustHaveHeader'));
      return;
    }

    if (parseErrors.length > 0) {
      alert(`${t('peopleTableView.csvParseErrorsPrefix')}\n${parseErrors.map(e => e.message).join('\n')}`);
      return;
    }

    if (!activeProjectId) {
      alert(t('peopleTableView.errorNoActiveProject'));
      return;
    }

    const created = [];
    const errors = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];

      const personData = {
        firstName: row['first name'] || row['firstname'] || '',
        lastName: row['last name'] || row['lastname'] || '',
        category: row['category'] || 'Person of Interest',
        status: row['status'] || 'Open',
        caseName: row['case'] || row['case name'] || row['casename'] || '',
        notes: row['notes'] || '',
        aliases: row['aliases'] ? row['aliases'].split(';') : [],
        osintData: [],
        attachments: [],
        connections: [],
        locations: [],
        custom_fields: {},
        project_id: activeProjectId,
      };

      if (!personData.firstName) {
        errors.push(t('peopleTableView.rowMissingFirstName', { row: i + 2 }));
        continue;
      }

      try {
        await peopleAPI.create(personData);
        created.push(personData.firstName + ' ' + personData.lastName);
      } catch (error) {
        errors.push(t('peopleTableView.rowError', { row: i + 2, message: error.message }));
      }
    }

    alert(`${t('peopleTableView.importCompletePrefix')}\n${t('peopleTableView.createdCount', { count: created.length })}\n${t('peopleTableView.errorsCount', { count: errors.length })}\n${errors.length > 0 ? '\n' + errors.join('\n') : ''}`);

    setBulkImportMode(false);
    setBulkData('');
    fetchPeople();
  };

  // Export to CSV
  const handleExportCSV = () => {
    // Not translated: the bulk-import parser above matches these column names case-insensitively but in English only
    const headers = ['First Name', 'Last Name', 'Category', 'Status', 'Case', 'Notes', 'Connections'];
    const rows = people.map(person => [
      person.first_name || '',
      person.last_name || '',
      person.category || '',
      person.status || '',
      person.case_name || '',
      (person.notes || '').replace(/,/g, ';'),
      getRelationshipCount(person.id)
    ]);

    const csv = [
      headers.join(','),
      ...rows.map(row => row.join(','))
    ].join('\n');

    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `people-export-${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
  };

  const getStatusColor = (status) => {
    const statusConfig = statusOptions.find(s => s.value === status);
    const colorMap = {
      green: 'bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-400',
      yellow: 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-400',
      gray: 'bg-gray-100 dark:bg-slate-700 text-gray-800 dark:text-slate-200',
      blue: 'bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-400'
    };
    return colorMap[statusConfig?.color] || 'bg-gray-100 dark:bg-slate-700 text-gray-800 dark:text-slate-200';
  };

  const getCategoryColor = (category) => {
    const colors = {
      'Person of Interest': 'bg-red-100 dark:bg-red-900/30 text-red-800 dark:text-red-400',
      'Client': 'bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-400',
      'Witness': 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-400',
      'Victim': 'bg-purple-100 dark:bg-purple-900/30 text-purple-800 dark:text-purple-400',
      'Suspect': 'bg-orange-100 dark:bg-orange-900/30 text-orange-800 dark:text-orange-400'
    };
    return colors[category] || 'bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-400';
  };

  // A column heading that sorts: A→Z, Z→A, then back to newest first.
  const renderSortHeader = (key, label) => {
    const dir = sort?.key === key ? sort.dir : null;
    const Icon = dir === 'asc' ? ArrowUp : dir === 'desc' ? ArrowDown : ArrowUpDown;
    return (
      <th
        aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none'}
        className="px-4 py-3 text-start text-xs font-semibold text-gray-700 dark:text-slate-300"
      >
        <button
          type="button"
          onClick={() => setSort(nextSort(sort, key))}
          className="flex items-center gap-x-1 uppercase tracking-wider hover:text-gray-900 dark:hover:text-white"
        >
          {label}
          <Icon aria-hidden="true" className={`w-3 h-3 shrink-0 ${dir ? '' : 'opacity-40'}`} />
        </button>
      </th>
    );
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white dark:bg-gray-800 backdrop-blur-xl border border-gray-300 dark:border-gray-600 shadow-glass-lg rounded-lg-lg p-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-x-2">
            <button
              onClick={() => setShowQuickAdd(!showQuickAdd)}
              className="px-4 py-2 bg-accent-primary text-white rounded-lg hover:bg-accent-primary-hover transition-all flex items-center gap-x-2"
            >
              <Plus className="w-4 h-4" />
              <span>{t('peopleTableView.quickAdd')}</span>
            </button>
            <button
              onClick={() => setShowBulkRelationships(true)}
              className="px-4 py-2 bg-accent-secondary text-white rounded-lg hover:bg-cyan-700 transition-all flex items-center gap-x-2"
            >
              <LinkIcon className="w-4 h-4" />
              <span>{t('peopleTableView.bulkRelationships')}</span>
            </button>

            <button
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2 bg-gray-50 dark:bg-gray-700 border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-slate-300 rounded-lg hover:shadow-md transition-all flex items-center gap-x-2"
            >
              <Upload className="w-4 h-4" />
              <span>{t('peopleTableView.importCsv')}</span>
            </button>

            <button
              onClick={handleExportCSV}
              className="px-4 py-2 bg-gray-50 dark:bg-gray-700 border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-slate-300 rounded-lg hover:shadow-md transition-all flex items-center gap-x-2"
            >
              <Download className="w-4 h-4" />
              <span>{t('peopleTableView.exportCsv')}</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              onChange={handleCSVImport}
              className="hidden"
            />
          </div>

          {selectedIds.length > 0 && (
            <div className="flex items-center gap-x-2 bg-blue-50 px-4 py-2 rounded-lg">
              <Check className="w-4 h-4 text-blue-600" />
              <span className="text-sm font-medium text-blue-800">
                {t('peopleTableView.selectedCount', { count: selectedIds.length })}
              </span>
              <button
                onClick={deleteSelected}
                disabled={deleting}
                className="px-2 py-1 text-sm font-medium text-white bg-red-600 rounded-md hover:bg-red-700 disabled:opacity-50 flex items-center gap-x-1"
              >
                <Trash2 className="w-4 h-4" />
                {t('peopleTableView.deleteSelected')}
              </button>
              <button
                title={t('peopleTableView.clearSelection')}
                onClick={() => setSelectedRows(new Set())}
                className="text-blue-600 hover:text-blue-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Quick Add Row */}
      {showQuickAdd && (
        <div className="bg-white dark:bg-gray-800 backdrop-blur-xl border border-blue-300 shadow-glass-lg rounded-lg-lg p-4 bg-blue-50/50">
          <div className="flex items-center gap-x-3">
            <input
              type="text"
              placeholder={t('peopleTableView.firstNameRequiredPlaceholder')}
              value={quickAddData.firstName}
              onChange={(e) => setQuickAddData({ ...quickAddData, firstName: e.target.value })}
              className="flex-1 px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
            <input
              type="text"
              placeholder={t('peopleTableView.lastNamePlaceholder')}
              value={quickAddData.lastName}
              onChange={(e) => setQuickAddData({ ...quickAddData, lastName: e.target.value })}
              className="flex-1 px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
            <select
              value={quickAddData.category}
              onChange={(e) => setQuickAddData({ ...quickAddData, category: e.target.value })}
              className="px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            >
              {personCategories.map(cat => (
                <option key={cat.value} value={cat.value}>{cat.label}</option>
              ))}
            </select>
            <select
              value={quickAddData.status}
              onChange={(e) => setQuickAddData({ ...quickAddData, status: e.target.value })}
              className="px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            >
              {personStatuses.map(stat => (
                <option key={stat.value} value={stat.value}>{stat.label}</option>
              ))}
            </select>
            <input
              type="text"
              placeholder={t('peopleTableView.caseNamePlaceholder')}
              value={quickAddData.caseName}
              onChange={(e) => setQuickAddData({ ...quickAddData, caseName: e.target.value })}
              className="flex-1 px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
            <button
              onClick={handleQuickAdd}
              className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-all flex items-center gap-x-2"
            >
              <UserPlus className="w-4 h-4" />
              <span>{t('common.add')}</span>
            </button>
            <button
              onClick={() => setShowQuickAdd(false)}
              className="p-2 text-gray-600 dark:text-slate-400 hover:text-gray-800 dark:hover:text-slate-200 transition-all"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* Bulk Import Modal */}
      {bulkImportMode && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-gray-800 backdrop-blur-xl border border-gray-300 dark:border-gray-600 shadow-glass-lg rounded-lg-lg p-6 max-w-4xl w-full max-h-[80vh] overflow-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xl font-bold text-gray-900 dark:text-slate-100">{t('peopleTableView.bulkImportPreview')}</h3>
              <button
                onClick={() => setBulkImportMode(false)}
                className="text-gray-600 dark:text-slate-400 hover:text-gray-800 dark:hover:text-slate-200"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-4">
              <div className="flex items-start gap-x-2">
                <AlertCircle className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                <div className="text-sm text-blue-800">
                  <p className="font-medium mb-1">{t('peopleTableView.csvFormatLabel')}</p>
                  <p>{t('peopleTableView.csvFormatColumns')}</p>
                  <p className="text-xs mt-1 text-blue-600">{t('peopleTableView.csvAliasesHint')}</p>
                </div>
              </div>
            </div>

            <textarea
              value={bulkData}
              onChange={(e) => setBulkData(e.target.value)}
              className="w-full h-64 px-4 py-3 border border-gray-300 dark:border-slate-600 rounded-lg font-mono text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              placeholder={t('peopleTableView.csvPastePlaceholder')}
            />

            <div className="flex items-center justify-end gap-x-3 mt-4">
              <button
                onClick={() => setBulkImportMode(false)}
                className="px-4 py-2 text-gray-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg transition-all"
              >
                {t('common.cancel')}
              </button>
              <button
                onClick={processBulkImport}
                className="px-6 py-2 bg-accent-primary text-white rounded-lg hover:bg-accent-primary-hover transition-all flex items-center gap-x-2"
              >
                <Upload className="w-4 h-4" />
                <span>{t('peopleTableView.importNPeople', { count: bulkData.split('\n').length - 1 })}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="bg-white dark:bg-gray-800 backdrop-blur-xl border border-gray-300 dark:border-gray-600 shadow-glass-lg rounded-lg-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-linear-to-r from-gray-50 to-gray-100 border-b border-gray-200 dark:border-slate-700">
              <tr>
                <th className="px-4 py-3 text-start">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    aria-label={t('peopleTableView.selectAll')}
                    onChange={selectAll}
                    className="rounded-sm border-gray-300 dark:border-slate-600"
                  />
                </th>
                {renderSortHeader('id', t('peopleTableView.columnId'))}
                {renderSortHeader('name', t('peopleTableView.columnName'))}
                {renderSortHeader('category', t('peopleTableView.columnCategory'))}
                {renderSortHeader('status', t('peopleTableView.columnStatus'))}
                {renderSortHeader('case', t('peopleTableView.columnCase'))}
                {renderSortHeader('connections', t('peopleTableView.columnConnections'))}
                {renderSortHeader('created', t('peopleTableView.columnCreated'))}
                <th className="px-4 py-3 text-end text-xs font-semibold text-gray-700 dark:text-slate-300 uppercase tracking-wider">{t('peopleTableView.columnActions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-slate-700">
              {sortedPeople.map((person, index) => (
                <tr
                  key={person.id}
                  className={`hover:bg-blue-50/30 dark:hover:bg-blue-900/20 transition-colors ${
                    selectedRows.has(person.id) ? 'bg-blue-50/50 dark:bg-blue-900/30' : ''
                  } ${index % 2 === 0 ? 'bg-white/50 dark:bg-slate-800/50' : 'bg-gray-50/30 dark:bg-slate-900/30'}`}
                >
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={selectedRows.has(person.id)}
                      onChange={() => toggleRowSelection(person.id)}
                      aria-label={t('peopleTableView.selectRow', { name: getFullName(person) })}
                      className="rounded-sm border-gray-300 dark:border-slate-600"
                    />
                  </td>

                  {/* Entry ID */}
                  <td className="px-4 py-3 whitespace-nowrap font-mono text-xs text-gray-600 dark:text-gray-400">{entryId('person', person.id)}</td>

                  {/* Name */}
                  <td className="px-4 py-3">
                    {editingRow === person.id ? (
                      <div className="flex gap-x-2">
                        <input
                          type="text"
                          value={editData.firstName}
                          onChange={(e) => setEditData({ ...editData, firstName: e.target.value })}
                          className="px-2 py-1 border border-gray-300 dark:border-slate-600 rounded-sm w-24 text-sm"
                          placeholder={t('peopleTableView.firstPlaceholder')}
                        />
                        <input
                          type="text"
                          value={editData.lastName}
                          onChange={(e) => setEditData({ ...editData, lastName: e.target.value })}
                          className="px-2 py-1 border border-gray-300 dark:border-slate-600 rounded-sm w-24 text-sm"
                          placeholder={t('peopleTableView.lastPlaceholder')}
                        />
                      </div>
                    ) : (
                      <div className="font-medium text-gray-900 dark:text-slate-100">{getFullName(person)}<DeceasedBadge person={person} /></div>
                    )}
                  </td>

                  {/* Category */}
                  <td className="px-4 py-3">
                    {editingRow === person.id ? (
                      <select
                        value={editData.category}
                        onChange={(e) => setEditData({ ...editData, category: e.target.value })}
                        className="px-2 py-1 border border-gray-300 dark:border-slate-600 rounded-sm text-sm"
                      >
                        {personCategories.map(cat => (
                          <option key={cat.value} value={cat.value}>{cat.label}</option>
                        ))}
                      </select>
                    ) : (
                      <span className={`inline-flex px-2 py-1 text-xs font-medium rounded-full ${getCategoryColor(person.category)}`}>
                        {optionLabel(t, 'person_category', person.category)}
                      </span>
                    )}
                  </td>

                  {/* Status */}
                  <td className="px-4 py-3">
                    {editingRow === person.id ? (
                      <select
                        value={editData.status}
                        onChange={(e) => setEditData({ ...editData, status: e.target.value })}
                        className="px-2 py-1 border border-gray-300 dark:border-slate-600 rounded-sm text-sm"
                      >
                        {personStatuses.map(stat => (
                          <option key={stat.value} value={stat.value}>{stat.label}</option>
                        ))}
                      </select>
                    ) : (
                      <span className={`inline-flex px-2 py-1 text-xs font-medium rounded-full ${getStatusColor(person.status)}`}>
                        {optionLabel(t, 'person_status', person.status)}
                      </span>
                    )}
                  </td>

                  {/* Case */}
                  <td className="px-4 py-3">
                    {editingRow === person.id ? (
                      <input
                        type="text"
                        value={editData.caseName}
                        onChange={(e) => setEditData({ ...editData, caseName: e.target.value })}
                        className="px-2 py-1 border border-gray-300 dark:border-slate-600 rounded-sm w-full text-sm"
                        placeholder={t('peopleTableView.caseNameShortPlaceholder')}
                      />
                    ) : (
                      <span className="text-sm text-gray-600 dark:text-gray-400">{person.case_name || '-'}</span>
                    )}
                  </td>

                  {/* Connections */}
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-x-1">
                      <LinkIcon className="w-4 h-4 text-gray-400 dark:text-slate-500" />
                      <span className="text-sm text-gray-900 dark:text-slate-100 font-medium">
                        {getRelationshipCount(person.id)}
                      </span>
                    </div>
                  </td>

                  {/* Created */}
                  <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-600 dark:text-gray-400">{formatDate(person.created_at)}</td>

                  {/* Actions */}
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-x-2">
                      {editingRow === person.id ? (
                        <>
                          <button
                            onClick={() => handleSave(person.id)}
                            className="p-1.5 text-green-600 hover:bg-green-50 dark:hover:bg-green-900/30 rounded-sm transition-all"
                            title={t('common.save')}
                          >
                            <Save className="w-4 h-4" />
                          </button>
                          <button
                            onClick={handleCancel}
                            className="p-1.5 text-gray-600 dark:text-slate-400 hover:bg-gray-50 dark:hover:bg-slate-700 rounded-sm transition-all"
                            title={t('common.cancel')}
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            onClick={() => setSelectedPersonForDetail(person)}
                            className="p-1.5 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-sm transition-all"
                            title={t('peopleList.viewDetails')}
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleEdit(person)}
                            className="p-1.5 text-gray-600 dark:text-slate-400 hover:bg-gray-50 dark:hover:bg-slate-700 rounded-sm transition-all"
                            title={t('peopleTableView.quickEdit')}
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => setEditingPerson(person)}
                            className="p-1.5 text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-900/30 rounded-sm transition-all"
                            title={t('peopleTableView.fullEdit')}
                          >
                            <Edit2 className="w-4 h-4" fill="currentColor" />
                          </button>
                          <button
                            onClick={() => handleDelete(person.id)}
                            className="p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-sm transition-all"
                            title={t('common.delete')}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {people.length === 0 && (
            <div className="text-center py-12 text-gray-500 dark:text-gray-400">
              <UserPlus className="w-12 h-12 mx-auto mb-3 text-gray-400 dark:text-slate-500" />
              <p>{t('peopleTableView.noPeopleYet')}</p>
            </div>
          )}
        </div>
      </div>

      {/* Bulk Relationship Tool Modal */}
      {showBulkRelationships && (
        <BulkRelationshipTool
          onClose={() => setShowBulkRelationships(false)}
          people={people}
          onComplete={fetchPeople}
        />
      )}
    </div>
  );
};

export default PeopleTableView;
