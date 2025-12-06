import { useTranslation } from 'react-i18next'
import { Languages } from 'lucide-react'

const LANGUAGES = [
  { code: 'zh-TW', name: '繁體中文', flag: '🇹🇼' },
  { code: 'en', name: 'English', flag: '🇺🇸' },
  { code: 'ja', name: '日本語', flag: '🇯🇵' },
]

function LanguageSelector() {
  const { i18n } = useTranslation()

  const handleLanguageChange = (languageCode) => {
    i18n.changeLanguage(languageCode)
  }

  return (
    <div className="card">
      <div className="flex items-center gap-2 mb-4">
        <Languages size={20} className="text-blue-500" />
        <h3 className="font-bold text-lg">語言 / Language / 言語</h3>
      </div>

      <div className="grid grid-cols-1 gap-2">
        {LANGUAGES.map((lang) => (
          <button
            key={lang.code}
            onClick={() => handleLanguageChange(lang.code)}
            className={`
              flex items-center gap-3 p-3 rounded-lg border-2 transition-all
              ${
                i18n.language === lang.code
                  ? 'border-blue-500 bg-blue-50 text-blue-700'
                  : 'border-gray-200 hover:border-blue-300 hover:bg-gray-50'
              }
            `}
          >
            <span className="text-2xl">{lang.flag}</span>
            <div className="flex-1 text-left">
              <div className="font-bold">{lang.name}</div>
              <div className="text-xs text-gray-500">{lang.code}</div>
            </div>
            {i18n.language === lang.code && (
              <div className="w-3 h-3 bg-blue-500 rounded-full"></div>
            )}
          </button>
        ))}
      </div>
    </div>
  )
}

export default LanguageSelector
