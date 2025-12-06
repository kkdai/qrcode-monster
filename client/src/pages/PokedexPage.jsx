import { useTranslation } from 'react-i18next'

function PokedexPage() {
  const { t } = useTranslation()

  return (
    <div className="p-4 pb-24">
      <h1 className="text-2xl font-bold mb-4">{t('pokedex.title')}</h1>
      <div className="mb-4">
        <div className="bg-white rounded-lg p-4 shadow">
          <div className="flex justify-between items-center mb-2">
            <span className="text-gray-600">{t('pokedex.collectionProgress')}</span>
            <span className="font-bold">0 / 100</span>
          </div>
          <div className="w-full bg-gray-200 rounded-full h-2">
            <div className="bg-blue-500 h-2 rounded-full" style={{ width: '0%' }}></div>
          </div>
        </div>
      </div>

      <div className="card">
        <p className="text-gray-600 text-center py-8">
          {t('pokedex.comingSoon')}
        </p>
        <p className="text-sm text-gray-500 text-center">
          {t('pokedex.description')}
        </p>
      </div>
    </div>
  )
}

export default PokedexPage
