import { useTranslation } from 'react-i18next';
import { isolateList } from '../../utils/bidi';
import { optionLabel } from '../../utils/optionLabels';
import { Search, Download, SortAsc, SortDesc, Network, Tag, Briefcase, MapPin, FileText, Database } from 'lucide-react';
import DeceasedBadge from '../DeceasedBadge';
import { formatDate, personAge } from '../../utils/format';

const SearchResults = ({
  results, totalResults, loading,
  searchParams, setSearchParams,
  selectedResultIds, setSelectedResultIds,
  onSelectPerson,
  exportResults,
  showReportGenerator, setShowReportGenerator,
}) => {
  const { t } = useTranslation();
  const getFullName = (person) => `${person.first_name || ''} ${person.last_name || ''}`.trim();

  return (
<div className="flex-1 flex flex-col">
  <div className="p-6 border-b bg-white dark:bg-slate-800">
    <div className="flex items-center justify-between">
      <div>
        <h3 className="text-lg font-semibold">{t('searchResults.title')}</h3>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          {totalResults > 0 ? t('searchResults.foundResults', { count: totalResults }) : t('searchResults.noSearchYet')}
        </p>
      </div>

      <div className="flex items-center gap-x-2">
        {/* Sorting */}
        <div className="flex items-center gap-x-2">
          <label className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('searchResults.sortByLabel')}</label>
          <select
            value={searchParams.sortBy}
            onChange={(e) => setSearchParams({ ...searchParams, sortBy: e.target.value })}
            className="px-3 py-1 border rounded-md text-sm"
          >
            <option value="name">{t('toolsList.sortName')}</option>
            <option value="created_at">{t('searchResults.sortCreatedDate')}</option>
            <option value="updated_at">{t('searchResults.sortUpdatedDate')}</option>
            <option value="connections">{t('searchResults.sortConnections')}</option>
          </select>

          <button
            onClick={() => setSearchParams({
              ...searchParams,
              sortOrder: searchParams.sortOrder === 'asc' ? 'desc' : 'asc'
            })}
            className="p-1 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-sm"
          >
            {searchParams.sortOrder === 'asc' ? (
              <SortAsc className="w-4 h-4" />
            ) : (
              <SortDesc className="w-4 h-4" />
            )}
          </button>
        </div>
        
        {results.length > 0 && (
          <>
            <button
              onClick={exportResults}
              className="px-3 py-1 bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-slate-300 rounded-md hover:bg-gray-200 dark:hover:bg-slate-600 flex items-center text-sm"
            >
              <Download className="w-4 h-4 me-1" />
              {t('searchResults.exportCsv')}
            </button>

            <button
              onClick={() => setShowReportGenerator(true)}
              disabled={selectedResultIds.length === 0}
              className="px-3 py-1 bg-blue-600 text-white rounded-md hover:bg-blue-700 flex items-center text-sm disabled:opacity-50"
            >
              <FileText className="w-4 h-4 me-1" />
              {t('searchResults.generateReport', { count: selectedResultIds.length })}
            </button>
          </>
        )}
      </div>
    </div>
  </div>
  
  {/* Results List */}
  <div className="flex-1 overflow-y-auto p-6">
    {results.length > 0 ? (
      <div className="space-y-4">
        <div className="flex items-center gap-x-2 text-sm text-gray-600 dark:text-gray-400">
          <input
            type="checkbox"
            checked={selectedResultIds.length === results.length}
            onChange={(e) => {
              if (e.target.checked) {
                setSelectedResultIds(results.map(r => r.id));
              } else {
                setSelectedResultIds([]);
              }
            }}
            className="h-4 w-4 text-blue-600 rounded-sm"
          />
          <span>{t('searchResults.selectAll')}</span>
        </div>
        
        {results.map(person => (
          <div key={person.id} className="bg-white dark:bg-slate-800 rounded-lg shadow-xs border p-4 hover:shadow-md transition-shadow">
            <div className="flex items-start justify-between">
              <div className="flex items-start gap-x-3">
                <input
                  type="checkbox"
                  checked={selectedResultIds.includes(person.id)}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setSelectedResultIds([...selectedResultIds, person.id]);
                    } else {
                      setSelectedResultIds(selectedResultIds.filter(id => id !== person.id));
                    }
                  }}
                  className="h-4 w-4 text-blue-600 rounded-sm mt-1"
                />
                
                <div>
                  <h4 className="font-semibold text-gray-900 dark:text-gray-100">
                    {getFullName(person)}
                    {personAge(person) !== null && (
                      <span className="text-gray-500 dark:text-slate-400 font-normal text-sm ms-2">
                        ({person.deceased ? t('deceased.diedAged', { age: personAge(person) }) : `${personAge(person)} years old`})
                      </span>
                    )}
                    <DeceasedBadge person={person} />
                  </h4>
                  
                  {person.aliases && person.aliases.length > 0 && (
                    <p className="text-sm text-gray-600 dark:text-gray-400">{t('peopleList.akaLabel', { aliases: isolateList(person.aliases) })}</p>
                  )}
                  
                  <div className="mt-2 flex flex-wrap gap-2">
                    {person.category && (
                      <span className="inline-flex items-center px-2 py-1 rounded-full text-xs bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300">
                        <Tag className="w-3 h-3 me-1" />
                        {optionLabel(t, 'person_category', person.category)}
                      </span>
                    )}
                    
                    {person.status && (
                      <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs ${
                        person.status === 'Open' ? 'bg-green-100 text-green-800' :
                        person.status === 'Being Investigated' ? 'bg-yellow-100 text-yellow-800' :
                        'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300'
                      }`}>
                        {optionLabel(t, 'person_status', person.status)}
                      </span>
                    )}
                    
                    {person.case_name && (
                      <span className="inline-flex items-center px-2 py-1 rounded-full text-xs bg-purple-100 text-purple-800">
                        <Briefcase className="w-3 h-3 me-1" />
                        {person.case_name}
                      </span>
                    )}
                    
                    <span className="inline-flex items-center px-2 py-1 rounded-full text-xs bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300">
                      <Network className="w-3 h-3 me-1" />
                      {t('peopleList.connectionsCount', { count: person.connections?.length || 0 })}
                    </span>

                    {person.locations && person.locations.length > 0 && (
                      <span className="inline-flex items-center px-2 py-1 rounded-full text-xs bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300">
                        <MapPin className="w-3 h-3 me-1" />
                        {t('searchResults.locationsCount', { count: person.locations.length })}
                      </span>
                    )}

                    {person.osint_data && person.osint_data.length > 0 && (
                      <span className="inline-flex items-center px-2 py-1 rounded-full text-xs bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300">
                        <Database className="w-3 h-3 me-1" />
                        {t('searchResults.osintCount', { count: person.osint_data.length })}
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-gray-500 dark:text-slate-400 mt-2">
                    {t('searchResults.updatedOn', { date: formatDate(person.updated_at || person.created_at) })}
                  </p>
                </div>
              </div>

              <button
                onClick={() => onSelectPerson(person)}
                className="px-3 py-1 bg-blue-600 text-white rounded-md hover:bg-blue-700 text-sm"
              >
                {t('peopleList.viewDetails')}
              </button>
            </div>
          </div>
        ))}
      </div>
    ) : (
      <div className="text-center py-12">
        <Search className="w-12 h-12 text-gray-400 dark:text-slate-500 mx-auto mb-4" />
        <p className="text-gray-500 dark:text-gray-500 dark:text-gray-400">
          {totalResults === 0 && searchParams.searchText ?
            t('searchResults.noResultsFound') :
            t('searchResults.useFiltersHint')}
        </p>
      </div>
    )}
  </div>
</div>
  );
};

export default SearchResults;
