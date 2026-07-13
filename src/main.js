import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import { router } from './app/router'
import { useAuthStore } from './stores/auth.store'

import './styles/tokens.css'
import './styles/base.css'
import './styles/layout.css'
import './styles/components.css'
import './styles/auth.css'
import './styles/landing.css'
import './styles/learning.css'
import './styles/admin.css'
import './styles/animations.css'

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)

const authStore = useAuthStore()
authStore.initializeAuthListener()

app.use(router)
app.mount('#app')