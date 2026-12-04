import { resetSearch } from './search.js';

// inicia los eventos relacionados a el jugador
export function initPlayerEvents() {
    // evento de cerrar jugador (reinicia la búsqueda)
    for (const id of ['close-btn', 'compact-home-btn']) {
        document.getElementById(id).addEventListener('click', () => resetSearch());
    }
}
