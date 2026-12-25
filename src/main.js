import { createApp } from 'vue'
import App from './App.vue'
import './assets/main.css'

window.__owaImageFailed = (img) => {
  const fallback = document.createElement('div')
  fallback.className = 'image-not-found'
  fallback.textContent = 'no image found'
  img.replaceWith(fallback)
  window.dispatchEvent(new CustomEvent('owa:image-failed', {
    detail: { artworkId: img.dataset.artworkId },
  }))
}

createApp(App).mount('#app')
