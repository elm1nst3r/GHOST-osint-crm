// File: frontend/src/components/BusinessList.jsx
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Building2, Search, Plus, Edit2, Trash2, Users, MapPin, Phone, Mail, Globe, User, Eye } from 'lucide-react';
import { businessAPI } from '../utils/api';
import { useData } from '../contexts/DataContext';
import { useUI } from '../contexts/UIContext';
import { entryId, matchesEntryId } from '../utils/entryId';
import { isolateList } from '../utils/bidi';

const BusinessList = () => {
  const { t } = useTranslation();
  const { businesses, fetchBusinesses } = useData();
  const { setShowAddBusinessForm, setEditingBusiness, setSelectedBusinessForDetail } = useUI();
  const [searchTerm, setSearchTerm] = useState('');
  const [filterIndustry, setFilterIndustry] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  const filteredBusinesses = businesses.filter(business => {
    const matchesSearch = searchTerm === '' ||
      business.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (business.trade_names || []).some(name => name.toLowerCase().includes(searchTerm.toLowerCase())) ||
      matchesEntryId('business', business.id, searchTerm) ||
      (business.owner_name && business.owner_name.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (business.city && business.city.toLowerCase().includes(searchTerm.toLowerCase()));
    
    const matchesIndustry = filterIndustry === '' || business.industry === filterIndustry;
    const matchesStatus = filterStatus === '' || business.status === filterStatus;
    
    return matchesSearch && matchesIndustry && matchesStatus;
  });

  const handleDelete = async (id) => {
    if (window.confirm(t('businessList.confirmDeleteBusiness'))) {
      try {
        await businessAPI.delete(id);
        fetchBusinesses();
      } catch (error) {
        console.error('Error deleting business:', error);
        alert(t('businessList.errorDeleteBusiness'));
      }
    }
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'active': return 'bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-400';
      case 'inactive': return 'bg-gray-100 dark:bg-slate-700 text-gray-800 dark:text-slate-200';
      case 'dissolved': return 'bg-red-100 dark:bg-red-900/30 text-red-800 dark:text-red-400';
      default: return 'bg-gray-100 dark:bg-slate-700 text-gray-800 dark:text-slate-200';
    }
  };

  const getStatusLabel = (status) => {
    const known = {
      active: t('businessList.statusActive'),
      inactive: t('businessList.statusInactive'),
      dissolved: t('businessList.statusDissolved'),
    };
    return known[status] || (status.charAt(0).toUpperCase() + status.slice(1));
  };

  const uniqueIndustries = [...new Set(businesses.map(b => b.industry).filter(Boolean))];

  return (
    <div className="p-6">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-slate-100">{t('businessList.title')}</h1>
          <p className="text-sm text-gray-600 dark:text-slate-400 mt-1 flex items-center">
            <Building2 className="w-4 h-4 me-1" />
            {filteredBusinesses.length === businesses.length ? (
              <span>{t('businessList.countSimple', { count: businesses.length })}</span>
            ) : (
              <span>{t('businessList.countTotal', { count: filteredBusinesses.length, total: businesses.length })}</span>
            )}
          </p>
        </div>
        <button
          onClick={() => setShowAddBusinessForm(true)}
          className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 flex items-center"
        >
          <Plus className="w-4 h-4 me-2" />
          {t('businessList.addBusiness')}
        </button>
      </div>

      {/* Search and Filters */}
      <div className="mb-6 space-y-4">
        <div className="flex flex-wrap gap-4">
          <div className="flex-1 max-w-md">
            <div className="relative">
              <Search className="absolute inset-s-3 top-1/2 transform -translate-y-1/2 text-gray-400 dark:text-slate-500 w-5 h-5" />
              <input
                type="text"
                placeholder={t('businessList.searchPlaceholder')}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full ps-10 pe-3 py-2 border rounded-md focus:outline-hidden focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
          <select
            value={filterIndustry}
            onChange={(e) => setFilterIndustry(e.target.value)}
            className="px-3 py-2 border rounded-md focus:outline-hidden focus:ring-2 focus:ring-blue-500"
          >
            <option value="">{t('businessList.allIndustries')}</option>
            {uniqueIndustries.map(industry => (
              <option key={industry} value={industry}>{industry}</option>
            ))}
          </select>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-3 py-2 border rounded-md focus:outline-hidden focus:ring-2 focus:ring-blue-500"
          >
            <option value="">{t('businessList.allStatuses')}</option>
            <option value="active">{t('businessList.statusActive')}</option>
            <option value="inactive">{t('businessList.statusInactive')}</option>
            <option value="dissolved">{t('businessList.statusDissolved')}</option>
          </select>
        </div>
      </div>

      {/* Business Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredBusinesses.map(business => (
          <div key={business.id} className="bg-white dark:bg-slate-800 rounded-lg shadow-xs p-6 border hover:shadow-md transition-shadow">
            <div className="flex justify-between items-start mb-4">
              <div className="flex items-center gap-x-3">
                <div className="w-12 h-12 rounded-lg bg-green-100 flex items-center justify-center">
                  <Building2 className="w-6 h-6 text-green-600" />
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-gray-900 dark:text-slate-100">{business.name}</h3>
                  <p className="text-sm text-gray-500 dark:text-gray-400">
                    <span className="font-mono text-xs">{entryId('business', business.id)}</span>
                    {business.type && ` · ${business.type}`}
                  </p>
                  {business.trade_names?.length > 0 && (
                    <p className="text-sm text-gray-500 dark:text-gray-400">{t('businessList.tradeNamesLabel', { names: isolateList(business.trade_names) })}</p>
                  )}
                </div>
              </div>
              <div className="flex gap-x-1">
                <button
                  onClick={() => setSelectedBusinessForDetail(business)}
                  className="text-blue-600 dark:text-blue-400 hover:text-blue-700"
                  title={t('businessList.viewDetails')}
                >
                  <Eye className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setEditingBusiness(business)}
                  className="text-gray-600 dark:text-slate-400 hover:text-gray-700 dark:hover:text-slate-200"
                  title={t('common.edit')}
                >
                  <Edit2 className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handleDelete(business.id)}
                  className="text-red-600 hover:text-red-700"
                  title={t('common.delete')}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
            
            <div className="space-y-2">
              {business.industry && (
                <div className="flex items-center text-sm">
                  <Building2 className="w-4 h-4 me-2 text-gray-400 dark:text-slate-500" />
                  <span className="text-gray-600 dark:text-gray-400">{business.industry}</span>
                </div>
              )}
              
              {business.owner_name && business.owner_name.trim() && (
                <div className="flex items-center text-sm">
                  <User className="w-4 h-4 me-2 text-gray-400 dark:text-slate-500" />
                  <span className="text-gray-600 dark:text-gray-400">
                    {t('businessList.ownerLabel', { name: business.owner_name })}
                  </span>
                </div>
              )}
              
              {business.no_owner && (
                <div className="flex items-center text-sm">
                  <User className="w-4 h-4 me-2 text-gray-400 dark:text-slate-500" />
                  <span className="text-gray-600 dark:text-gray-400">{t('businessList.noOwner')}</span>
                </div>
              )}

              {business.city && (
                <div className="flex items-center text-sm">
                  <MapPin className="w-4 h-4 me-2 text-gray-400 dark:text-slate-500" />
                  <span className="text-gray-600 dark:text-gray-400">
                    {[business.city, business.state, business.country]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                </div>
              )}
              
              {Array.isArray(business.employees) && business.employees.length > 0 && (
                <div className="flex items-center text-sm">
                  <Users className="w-4 h-4 me-2 text-gray-400 dark:text-slate-500" />
                  <span className="text-gray-600 dark:text-gray-400">{t('businessList.employeesCount', { count: business.employees.length })}</span>
                </div>
              )}
              
              <div className="flex items-center gap-x-3 text-sm">
                {business.phone && (
                  <a href={`tel:${business.phone}`} className="text-blue-600 hover:text-blue-700">
                    <Phone className="w-4 h-4" />
                  </a>
                )}
                {business.email && (
                  <a href={`mailto:${business.email}`} className="text-blue-600 hover:text-blue-700">
                    <Mail className="w-4 h-4" />
                  </a>
                )}
                {business.website && (
                  <a href={business.website} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:text-blue-700">
                    <Globe className="w-4 h-4" />
                  </a>
                )}
              </div>
            </div>
            
            {business.status && (
              <div className="mt-4">
                <span className={`inline-block px-2 py-1 text-xs rounded-full ${getStatusColor(business.status)}`}>
                  {getStatusLabel(business.status)}
                </span>
              </div>
            )}
          </div>
        ))}
      </div>

      {filteredBusinesses.length === 0 && (
        <div className="text-center py-12">
          <p className="text-gray-500 dark:text-gray-400">{t('businessList.noResultsFound')}</p>
        </div>
      )}
    </div>
  );
};

export default BusinessList;