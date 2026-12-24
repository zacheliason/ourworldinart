import { createApp } from 'vue'
import App from './App.vue'
import './assets/main.css'

window.__owaImageFailed = (img) => {
  const fallback = document.createElement('div')
  fallback.className = 'image-not-found'
  fallback.textContent = 'no image found'
  img.replaceWith(fallback)
}

createApp(App).mount('#app')
