import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import { zhCN } from './zh-CN'

void i18n.use(initReactI18next).init({
  lng: 'zh-CN',
  fallbackLng: 'en',
  resources: {
    'zh-CN': { translation: zhCN },
  },
  keySeparator: false,
  nsSeparator: false,
  interpolation: { escapeValue: false },
  returnNull: false,
})

export const displayPetName = (name: string) => (name === 'Mori' ? '小森' : name)

export default i18n
