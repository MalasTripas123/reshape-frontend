import { accountPreference, accountScope, onAccountEvent, updatePreference } from '../domain/account-store.js';

const LANGUAGE_STORAGE_KEY = 'artifactMinmaxingLanguage';
const LANGUAGE_EVENT = 'reshape-language-change';
const DEFAULT_LANGUAGE = 'es';
const SUPPORTED_LANGUAGES = ['es', 'en'];

const translations = {
    es: {
        characterCard: {
            title: 'Descargar tarjeta', format: 'Distribución', horizontal: 'Horizontal', vertical: 'Vertical',
            equipment: 'Equipamiento', square: 'Cuadrada', download: 'Descargar PNG', loading: 'Preparando vista previa…',
            preview: 'Tarjeta de {name} en distribución {layout}', error: 'No se pudo generar la tarjeta. Vuelve a abrir la vista previa para reintentar.',
            downloadError: 'No se pudo guardar el PNG. Intenta descargarlo de nuevo.',
            shortLevel: 'Niv.', empty: 'Sin equipar', attributes: 'Atributos', artifacts: 'Artefactos',
            main: 'Principal', totalCV: '{value} CV total', baseAttack: '{value} ATQ base',
            currentTheme: 'Tema actual', water: 'Reflejos de agua', blur: 'Difuminado', stars: 'Cielo estrellado', flat: 'Sin textura',
            illustration: 'Ilustración', chooseImage: 'Elegir imagen', zoom: 'Zoom', center: 'Centrar',
            feather: 'Difuminar bordes de la ilustración',
            highlightBuild: 'Resaltar atributos de la build', damageMode: 'Bonos de daño elemental',
            additionalData: 'Datos adicionales',
            characterElement: 'Solo el elemento del personaje', allElements: 'Todos los bonos elementales',
            specificElements: 'Bonos específicos', chooseElements: 'Bonos que se muestran',
            reset: 'Restaurar', removeImage: 'Quitar imagen',
            imageError: 'No se pudo abrir la imagen. Prueba con un archivo PNG, JPG o WebP.',
        },
        app: {
            tagline: 'Revisa tus artefactos y descubre cuánto puedes mejorar tu build.',
            footerDescription: 'Planificador de builds para Genshin Impact',
        },
        artifactRegistry: {
            title: 'Lista de Artefactos', filters: 'Filtros de artefactos', all: 'Todos', set: 'Set', piece: 'Pieza', slots: 'Piezas',
            character: 'Personaje', characterShort: 'PJ', main: 'Atributo principal', mainShort: 'Principal',
            mainNarrow: 'Princ.',
            subs: 'Subatributos requeridos', substats: 'Subatributos',
            loading: 'Cargando el registro…', loadError: 'No se pudo cargar el registro. Se muestran los artefactos del perfil cargado.',
            retry: 'Volver a intentar', empty: 'Este perfil no tiene artefactos registrados.', noMatches: 'Ningún artefacto coincide con estos filtros.',
            previous: 'Anterior', next: 'Siguiente', page: 'Página {page} de {pages} · {count} artefactos',
            sort: 'Ordenar artefactos', sortName: 'Nombre de pieza', sortAdded: 'Fecha de agregado', date: 'Fecha',
        },
        buildManager: {
            title: 'Gestionar builds', close: 'Cerrar', empty: 'Este perfil aún no tiene personajes escaneados.',
            current: 'Build actual', loading: 'Cargando historial…', loadError: 'No se pudo cargar el historial de builds.', retry: 'Volver a intentar',
            historyUnavailable: 'Este servidor aún no ofrece el historial de builds.',
            saving: 'Guardando…', saved: 'Visibilidad actualizada.', saveError: 'No se pudo actualizar la build visible.',
            automatic: 'Se muestra la última importada', pinned: 'Build visible fijada', useLatest: 'Mostrar siempre la última',
            visible: 'Visible', pinLatest: 'Fijar esta build visible', makeVisible: 'Mostrar esta build en el perfil',
            unknownDate: 'Fecha de importación desconocida', emptySlot: '{slot} sin equipar',
        },
        controls: {
            menu: 'Menú',
            settings: 'Ajustes',
            theme: 'Tema',
            background: 'Fondo',
            languageToggle: 'Idioma: ES',
            favorites: 'Favoritos',
            favorite: 'Favorito',
            noFavorites: 'Sin favoritos guardados',
            history: 'Historial',
            noHistory: 'Sin perfiles en el historial',
            removeFavorite: 'Quitar a {name} de favoritos',
            removeHistory: 'Quitar a {name} del historial',
            refreshProfile: 'Actualizar datos',
            autoTheme: 'Tema según elemento',
            lastUpdated: 'Actualizado {date}',
            unknownUpdate: 'Fecha de actualización no disponible',
            refreshIn: 'Actualizar ({seconds}s)',
            updating: 'ACTUALIZANDO',
        },
        backgrounds: {
            particles: 'Partículas',
            teyvat: 'Cielo de Teyvat',
            constellations: 'Constelaciones',
        },
        themes: {
            dark: 'Oscuro',
            light: 'Claro',
            pastel: 'Pastel',
            ocean: 'Océano',
            forest: 'Bosque',
            pyro: 'Pyro',
            hydro: 'Hydro',
            electro: 'Electro',
            dendro: 'Dendro',
            cryo: 'Cryo',
            anemo: 'Anemo',
            geo: 'Geo',
        },
        search: {
            placeholder: 'UID o nombre ya cargado',
            nameScope: 'Por nombre solo se buscan perfiles cargados previamente por UID.',
            uidRequired: 'Ingresa un UID.',
            uidInvalid: 'El UID debe tener al menos nueve dígitos y no empezar por cero.',
            nameResults: 'Coincidencias por nombre',
            nameNotFound: 'Ningún perfil guardado coincide con tu búsqueda.',
            moreNameMatches: 'Hay más coincidencias. Escribe más letras o ajusta los filtros.',
            nameUnavailable: 'La búsqueda por nombre no está disponible en este servidor. Prueba con el UID.',
            routeUnavailable: 'La búsqueda no está disponible en este servidor.',
            noFilterMatches: 'Ningún perfil coincide con estos filtros.',
            region: 'Región',
            anyRegion: 'Todas',
            unknownRegion: 'Región desconocida',
            rankOperator: 'Comparación de AR',
            connectionError: 'No se pudo conectar con el servidor.',
            notFound: 'Jugador no encontrado.',
            unavailable: 'Jugador no encontrado o perfil no disponible.',
            genericError: 'No se pudo buscar el jugador.',
            loadingSearch: 'Buscando jugador',
            loadingProfile: 'Cargando perfil',
            loadingRefresh: 'Actualizando datos',
            cooldownError: 'Espera {seconds}s antes de actualizar nuevamente.',
        },
        loading: {
            connecting: 'Conectando con el servidor...',
            starting: 'Iniciando Reshape',
            startupWaiting: 'El servidor sigue iniciando. La página se abrirá automáticamente.',
            startupErrorTitle: 'No se pudo iniciar Reshape',
            startupError: 'El servidor no está disponible en este momento. Puedes volver a intentar la conexión.',
            applicationError: 'La página no se cargó por completo. Intenta abrirla de nuevo.',
            retry: 'Volver a intentar',
            renderDelay: 'Render puede tardar unos segundos si el servidor estaba en reposo.',
            stillWaiting: 'Seguimos esperando la respuesta del backend.',
            waking: 'El servidor sigue despertando. La búsqueda continuará automáticamente.',
        },
        nav: {
            aria: 'Navegación de resultados',
            menu: 'Navegación',
            quickCharacters: 'Cambiar de personaje',
            home: 'Inicio',
            backHome: 'Volver al inicio',
            characters: 'Personajes',
            character: 'Personaje',
            artifacts: 'Artefactos',
            maximizer: 'Maximizador de atributos',
        },
        player: {
            stars: 'Estrellas',
            achievements: 'Logros',
            achievementsDetail: 'Total completado',
            abyss: 'Abismo Espiral',
            theater: 'Teatro Fantasía',
            stygian: 'Conflagración estigia',
            abyssDetail: 'Piso-sala · Estrellas totales',
            act: 'Acto {act}',
            arcana: 'Arcanas terminadas: {count}',
            arcanaUnavailable: 'Arcanas: este dato no está disponible en Enka.',
            difficulty: 'Dificultad {level}',
            noData: 'No disponible',
            namePlaceholder: 'Nombre Jugador',
            levelUnknown: 'Nivel no identificado',
        },
        sections: {
            characters: 'Personajes en Cuenta',
            attributes: 'Atributos del Personaje',
            artifacts: 'ARTEFACTOS',
            maximizer: 'Maximizador de atributos',
        },
        character: {
            noSetBonus: 'Ningún set equipado',
            weapon: 'Arma equipada',
            refinement: 'Refinamiento',
            constellation: 'Constelación',
            newBuild: 'Nuevo',
            talents: 'Talentos',
            normal: 'Ataque normal',
            skill: 'Habilidad elemental',
            burst: 'Habilidad definitiva',
            normalShort: 'Básico',
            skillShort: 'E',
            burstShort: 'Q',
            level: 'Nivel',
            metadataPending: 'Los datos de este personaje todavía no están disponibles en el catálogo.',
            toggleView: 'Alternar Vista',
            stats: {
                hp: 'Vida',
                attack: 'Ataque',
                defense: 'Defensa',
                energyRecharge: 'Recarga Energía',
                elementalMastery: 'Maestría Elemental',
                critRate: 'Prob. Crítico',
                critDamage: 'Daño Crítico',
                pyroDamage: 'Bono de daño Pyro',
                electroDamage: 'Bono de daño Electro',
                hydroDamage: 'Bono de daño Hydro',
                dendroDamage: 'Bono de daño Dendro',
                anemoDamage: 'Bono de daño Anemo',
                geoDamage: 'Bono de daño Geo',
                cryoDamage: 'Bono de daño Cryo',
                physicalDamage: 'Bono de daño Físico',
            },
        },
        artifacts: {
            unknown: 'Unknown',
            usefulMainStat: 'Atributo principal útil para la build',
            rating: '{count} de 5 estrellas',
            types: {
                EQUIP_BRACER: 'Flor',
                EQUIP_NECKLACE: 'Pluma',
                EQUIP_SHOES: 'Reloj',
                EQUIP_RING: 'Copa',
                EQUIP_DRESS: 'Corona',
            },
            stats: {
                physicalDamage: 'Físico%',
                physicalResistance: 'FísicoRes',
                healBonus: 'Bono Curación',
                healedBonus: 'Bono Curación Recibida',
            },
        },
        maximizer: {
            presets: 'Builds predeterminadas:',
            noPresets: 'Build pendiente de configurar. Puedes elegir las estadísticas manualmente.',
            custom: 'Personalizada',
            elementalGoblet: 'Copa con daño elemental',
            efficiencyTitle: 'Análisis de Eficiencia por Pieza',
            reshapeTitle: 'Simular Remodelación',
            substats: 'Subatributos',
            efficiency: 'Eficiencia',
            perfection: '% de perfección',
            calculationHelp: 'Cómo se calculan los subatributos y la eficiencia',
            rollEfficiencyHelp: 'Cada roll en un sub atributo puede tener una eficiencia de entre 70 y 100%.',
            fourStatsHelp: 'El sistema calcula el máximo considerando artefactos de 4 stats iniciales.',
            balanceHelp: 'El sistema calcula la eficiencia considerando que todos los atributos tienen el mismo impacto en el personaje, ya que es un cálculo de completitud más que de eficiencia para cada caso. El equilibrio en tu build depende de ti.',
            rollGoalSummary: 'Meta del planificador · Rolls faltantes: {missing} · Excedentes excluidos: {excess}. Los porcentajes se comparan con el máximo teórico.',
            rollGoalQuality: 'Se conservan los rolls de mayor RV de cada atributo.',
            excludedRolls: '{count} rolls excedentes excluidos',
            perfectionNoQuality: 'Sin considerar la calidad de los rolls',
            perfectionWithQuality: 'Considerando la calidad de los rolls',
            initialSubs: 'Subs iniciales',
            usefulRolls: 'Rolls útiles: {current} de {max} posibles en esta pieza',
            currentRv: 'RV Actual',
            piecePercent: 'de esta pieza',
            totalPercent: 'del total',
            maxPieceRv: 'RV max para esta pieza',
            theoreticalRv: 'RV max. teórico',
            totalRv: 'RV total:',
            filters: {
                HP: 'Vida', ATK: 'Ataque', DEF: 'Defensa',
                hp: 'Vida %',
                attack: 'Ataque %',
                defense: 'Defensa %',
                critRate: 'Prob. Crit',
                critDamage: 'Daño Crit',
                mastery: 'Maestría',
                recharge: 'Recarga',
            },
        },
        reshape: {
            empty: 'No hay piezas equipadas de 5★ a +20 con datos completos de rolls.',
            piece: 'Pieza equipada',
            emptySlot: 'Sin equipar',
            unavailablePiece: 'No disponible para remodelar',
            guarantee: 'Mejoras aseguradas',
            oneEnhancement: '1 mejora',
            enhancements: '{count} mejoras',
            priority: 'Subatributos prioritarios',
            useful: 'Atributo útil para esta build',
            baseline: 'Pieza actual · {useful} de {total} mejoras útiles · RV útil {rv}%',
            choosePair: 'Selecciona dos subatributos para calcular.',
            gain: 'Ganar rolls útiles',
            tie: 'Igualar rolls útiles',
            loss: 'Perder rolls útiles',
            higherRv: 'Superar el RV útil',
            compare: 'Comparar piezas equipadas',
            model: 'El modelo comunitario asigna 25 % a cada subatributo en un roll libre, aplica la garantía al final si hace falta y conserva los valores base.',
        },
    },
    en: {
        characterCard: {
            title: 'Download card', format: 'Layout', horizontal: 'Landscape', vertical: 'Portrait',
            equipment: 'Equipment', square: 'Square', download: 'Download PNG', loading: 'Preparing preview…',
            preview: 'Character card for {name} in {layout} layout', error: 'Could not generate the card. Reopen the preview to try again.',
            downloadError: 'Could not save the PNG. Try downloading it again.',
            shortLevel: 'Lv.', empty: 'Unequipped', attributes: 'Attributes', artifacts: 'Artifacts',
            main: 'Main stat', totalCV: '{value} total CV', baseAttack: '{value} Base ATK',
            currentTheme: 'Current theme', water: 'Water reflections', blur: 'Soft gradient', stars: 'Starry sky', flat: 'No texture',
            illustration: 'Illustration', chooseImage: 'Choose image', zoom: 'Zoom', center: 'Center',
            feather: 'Fade the illustration edges',
            highlightBuild: 'Highlight build stats', damageMode: 'Elemental damage bonuses',
            additionalData: 'Additional data',
            characterElement: 'Character’s element only', allElements: 'All elemental bonuses',
            specificElements: 'Specific bonuses', chooseElements: 'Bonuses to show',
            reset: 'Reset', removeImage: 'Remove image',
            imageError: 'Could not open the image. Try a PNG, JPG, or WebP file.',
        },
        artifactRegistry: {
            title: 'Artifact List', filters: 'Artifact filters', all: 'All', set: 'Set', piece: 'Piece', slots: 'Slots',
            character: 'Character', characterShort: 'Ch.', main: 'Main stat', mainShort: 'Main',
            mainNarrow: 'Main',
            subs: 'Required substats', substats: 'Substats',
            loading: 'Loading artifact records…', loadError: 'Could not load the artifact records. Showing artifacts from the loaded profile.',
            retry: 'Try again', empty: 'This profile has no recorded artifacts.', noMatches: 'No artifacts match these filters.',
            previous: 'Previous', next: 'Next', page: 'Page {page} of {pages} · {count} artifacts',
            sort: 'Sort artifacts', sortName: 'Piece name', sortAdded: 'Date added', date: 'Date',
        },
        buildManager: {
            title: 'Manage builds', close: 'Close', empty: 'This profile has no scanned characters yet.',
            current: 'Current build', loading: 'Loading history…', loadError: 'Could not load build history.', retry: 'Try again',
            historyUnavailable: 'Build history is not available on this server yet.',
            saving: 'Saving…', saved: 'Visibility updated.', saveError: 'Could not update the displayed build.',
            automatic: 'Showing the latest import', pinned: 'Displayed build pinned', useLatest: 'Always show the latest',
            visible: 'Visible', pinLatest: 'Pin this visible build', makeVisible: 'Show this build on the profile',
            unknownDate: 'Import date unknown', emptySlot: '{slot} unequipped',
        },
        app: {
            tagline: 'Review your artifacts and see how much you can improve your build.',
            footerDescription: 'Build planner for Genshin Impact',
        },
        controls: {
            menu: 'Menu',
            settings: 'Settings',
            theme: 'Theme',
            background: 'Background',
            languageToggle: 'Lang: EN',
            favorites: 'Favorites',
            favorite: 'Favorite',
            noFavorites: 'No saved favorites',
            history: 'History',
            noHistory: 'No profiles in your history',
            removeFavorite: 'Remove {name} from favorites',
            removeHistory: 'Remove {name} from history',
            refreshProfile: 'Refresh data',
            autoTheme: 'Theme by element',
            lastUpdated: 'Updated {date}',
            unknownUpdate: 'Update date unavailable',
            refreshIn: 'Refresh ({seconds}s)',
            updating: 'UPDATING',
        },
        backgrounds: {
            particles: 'Particles',
            teyvat: 'Teyvat Sky',
            constellations: 'Constellations',
        },
        themes: {
            dark: 'Dark',
            light: 'Light',
            pastel: 'Pastel',
            ocean: 'Ocean',
            forest: 'Forest',
            pyro: 'Pyro',
            hydro: 'Hydro',
            electro: 'Electro',
            dendro: 'Dendro',
            cryo: 'Cryo',
            anemo: 'Anemo',
            geo: 'Geo',
        },
        search: {
            placeholder: 'UID or previously loaded name',
            nameScope: 'Name search only includes profiles previously loaded by UID.',
            uidRequired: 'Enter a UID.',
            uidInvalid: 'A UID must have at least nine digits and cannot start with zero.',
            nameResults: 'Name matches',
            nameNotFound: 'No saved profiles match your search.',
            moreNameMatches: 'There are more matches. Type more letters or adjust the filters.',
            nameUnavailable: 'Name search is unavailable on this server. Try the UID.',
            routeUnavailable: 'Search is unavailable on this server.',
            noFilterMatches: 'No profiles match these filters.',
            region: 'Region',
            anyRegion: 'All',
            unknownRegion: 'Unknown region',
            rankOperator: 'AR comparison',
            connectionError: 'Could not connect to the server.',
            notFound: 'Player not found.',
            unavailable: 'Player not found or profile unavailable.',
            genericError: 'Could not search for the player.',
            loadingSearch: 'Searching player',
            loadingProfile: 'Loading profile',
            loadingRefresh: 'Refreshing data',
            cooldownError: 'Wait {seconds}s before refreshing again.',
        },
        loading: {
            connecting: 'Connecting to the server...',
            starting: 'Starting Reshape',
            startupWaiting: 'The server is still starting. The page will open automatically.',
            startupErrorTitle: 'Could not start Reshape',
            startupError: 'The server is unavailable right now. You can try connecting again.',
            applicationError: 'The page did not finish loading. Try opening it again.',
            retry: 'Try again',
            renderDelay: 'Render can take a few seconds if the server was asleep.',
            stillWaiting: 'Still waiting for the backend response.',
            waking: 'The server is still waking up. The search will continue automatically.',
        },
        nav: {
            aria: 'Results navigation',
            menu: 'Navigation',
            quickCharacters: 'Switch character',
            home: 'Home',
            backHome: 'Back to home',
            characters: 'Characters',
            character: 'Character',
            artifacts: 'Artifacts',
            maximizer: 'Attribute Maximizer',
        },
        player: {
            stars: 'Stars',
            achievements: 'Achievements',
            achievementsDetail: 'Total completed',
            abyss: 'Spiral Abyss',
            theater: 'Imaginarium Theater',
            stygian: 'Stygian Onslaught',
            abyssDetail: 'Floor-chamber · Total stars',
            act: 'Act {act}',
            arcana: 'Completed Arcana: {count}',
            arcanaUnavailable: 'Arcana: this information is unavailable from Enka.',
            difficulty: 'Difficulty {level}',
            noData: 'Unavailable',
            namePlaceholder: 'Player Name',
            levelUnknown: 'Unknown level',
        },
        sections: {
            characters: 'Account Characters',
            attributes: 'Character Attributes',
            artifacts: 'ARTIFACTS',
            maximizer: 'Attribute Maximizer',
        },
        character: {
            noSetBonus: 'No set equipped',
            weapon: 'Equipped weapon',
            refinement: 'Refinement',
            constellation: 'Constellation',
            newBuild: 'New',
            talents: 'Talents',
            normal: 'Normal Attack',
            skill: 'Elemental Skill',
            burst: 'Elemental Burst',
            normalShort: 'Normal',
            skillShort: 'E',
            burstShort: 'Q',
            level: 'Level',
            metadataPending: 'This character’s metadata is not available in the catalog yet.',
            toggleView: 'Toggle View',
            stats: {
                hp: 'HP',
                attack: 'Attack',
                defense: 'Defense',
                energyRecharge: 'Energy Recharge',
                elementalMastery: 'Elemental Mastery',
                critRate: 'CRIT Rate',
                critDamage: 'CRIT DMG',
                pyroDamage: 'Pyro DMG Bonus',
                electroDamage: 'Electro DMG Bonus',
                hydroDamage: 'Hydro DMG Bonus',
                dendroDamage: 'Dendro DMG Bonus',
                anemoDamage: 'Anemo DMG Bonus',
                geoDamage: 'Geo DMG Bonus',
                cryoDamage: 'Cryo DMG Bonus',
                physicalDamage: 'Physical DMG Bonus',
            },
        },
        artifacts: {
            unknown: 'Unknown',
            usefulMainStat: 'Useful main stat for the build',
            rating: '{count} out of 5 stars',
            types: {
                EQUIP_BRACER: 'Flower',
                EQUIP_NECKLACE: 'Plume',
                EQUIP_SHOES: 'Sands',
                EQUIP_RING: 'Goblet',
                EQUIP_DRESS: 'Circlet',
            },
            stats: {
                physicalDamage: 'Physical%',
                physicalResistance: 'PhysicalRes',
                healBonus: 'Healing Bonus',
                healedBonus: 'Incoming Healing',
            },
        },
        maximizer: {
            presets: 'Preset builds:',
            noPresets: 'Build not configured yet. You can select stats manually.',
            custom: 'Custom',
            elementalGoblet: 'Goblet with elemental damage',
            efficiencyTitle: 'Efficiency Analysis by Piece',
            reshapeTitle: 'Simulate Reshaping',
            substats: 'Substats',
            efficiency: 'Efficiency',
            perfection: 'Perfection %',
            calculationHelp: 'How substats and efficiency are calculated',
            rollEfficiencyHelp: 'Each substat roll can have an efficiency between 70 and 100%.',
            fourStatsHelp: 'The system calculates the maximum assuming artifacts with 4 starting stats.',
            balanceHelp: 'The system calculates efficiency assuming every attribute has the same impact on the character, so this is a completeness calculation more than a case-by-case efficiency score. Your build balance is up to you.',
            rollGoalSummary: 'Planner goals · Missing rolls: {missing} · Excess rolls excluded: {excess}. Percentages use the theoretical maximum.',
            rollGoalQuality: 'The highest-RV rolls of each stat are retained.',
            excludedRolls: '{count} excess rolls excluded',
            perfectionNoQuality: 'Without roll quality',
            perfectionWithQuality: 'With roll quality',
            initialSubs: 'Initial subs',
            usefulRolls: 'Useful rolls: {current} of {max} possible on this piece',
            currentRv: 'Current RV',
            piecePercent: 'of this piece',
            totalPercent: 'of total',
            maxPieceRv: 'Max RV for this piece',
            theoreticalRv: 'Theoretical max RV',
            totalRv: 'Total RV:',
            filters: {
                HP: 'HP', ATK: 'ATK', DEF: 'DEF',
                hp: 'HP %',
                attack: 'Attack %',
                defense: 'Defense %',
                critRate: 'CRIT Rate',
                critDamage: 'CRIT DMG',
                mastery: 'Mastery',
                recharge: 'Recharge',
            },
        },
        reshape: {
            empty: 'No equipped 5★ +20 pieces have complete roll data.',
            piece: 'Equipped piece',
            emptySlot: 'Unequipped',
            unavailablePiece: 'Unavailable for reshaping',
            guarantee: 'Guaranteed upgrades',
            oneEnhancement: '1 upgrade',
            enhancements: '{count} upgrades',
            priority: 'Priority substats',
            useful: 'Useful stat for this build',
            baseline: 'Current piece · {useful} of {total} useful upgrades · {rv}% useful RV',
            choosePair: 'Select two substats to calculate the odds.',
            gain: 'Gain useful rolls',
            tie: 'Match useful rolls',
            loss: 'Lose useful rolls',
            higherRv: 'Increase useful RV',
            compare: 'Compare equipped pieces',
            model: 'The community model assigns a 25% chance to each substat on a free roll, applies the guarantee late when needed, and retains base values.',
        },
    },
};

let currentLanguage = getInitialLanguage();

export function initLanguageEvents() {
    if (typeof document === 'undefined') return;

    applyLanguageToDocument();
    onAccountEvent('scope', () => setLanguage(accountPreference('language', getInitialLanguage(), browserLanguage()), false));

    document.getElementById('language-toggle-btn')?.addEventListener('click', (event) => {
        event.stopPropagation();
        toggleLanguage();
    });
}

export function getCurrentLanguage() {
    return currentLanguage;
}

export function setLanguage(language, persist = true) {
    const normalizedLanguage = normalizeLanguage(language);
    if (!normalizedLanguage || normalizedLanguage === currentLanguage) return;

    currentLanguage = normalizedLanguage;
    if (persist) {
        if (accountScope()) void updatePreference('language', currentLanguage);
        else saveLanguage(currentLanguage);
    }
    applyLanguageToDocument();
    if (typeof document !== 'undefined') {
        document.dispatchEvent(new CustomEvent(LANGUAGE_EVENT, {
            detail: { language: currentLanguage },
        }));
    }
}

export function toggleLanguage() {
    setLanguage(currentLanguage === 'es' ? 'en' : 'es');
}

export function onLanguageChange(handler) {
    if (typeof document === 'undefined') return;

    document.addEventListener(LANGUAGE_EVENT, handler);
}

export function t(key, replacements = {}) {
    const template = getTranslation(key, currentLanguage)
        ?? getTranslation(key, DEFAULT_LANGUAGE)
        ?? key;

    return Object.entries(replacements).reduce((text, [name, value]) => (
        text.replaceAll(`{${name}}`, String(value))
    ), template);
}

function applyLanguageToDocument() {
    if (typeof document === 'undefined') return;

    document.documentElement.lang = currentLanguage;

    const languageButton = document.getElementById('language-toggle-btn');
    if (languageButton) {
        languageButton.innerText = t('controls.languageToggle');
    }

    document.querySelectorAll('[data-i18n]').forEach(element => {
        element.innerText = t(element.dataset.i18n);
    });

    document.querySelectorAll('[data-i18n-placeholder]').forEach(element => {
        element.setAttribute('placeholder', t(element.dataset.i18nPlaceholder));
    });

    document.querySelectorAll('[data-i18n-title]').forEach(element => {
        element.setAttribute('title', t(element.dataset.i18nTitle));
    });

    document.querySelectorAll('[data-i18n-aria-label]').forEach(element => {
        element.setAttribute('aria-label', t(element.dataset.i18nAriaLabel));
    });
}

function getInitialLanguage() {
    return normalizeLanguage(getStoredLanguage()) || browserLanguage();
}

function browserLanguage() {
    return normalizeLanguage(typeof navigator === 'undefined' ? '' : navigator.language) || DEFAULT_LANGUAGE;
}

function normalizeLanguage(language) {
    const code = String(language ?? '').trim().toLowerCase().split('-')[0];
    return SUPPORTED_LANGUAGES.includes(code) ? code : null;
}

export function getStoredLanguage() {
    try {
        if (typeof window === 'undefined') return null;
        return window.localStorage?.getItem(LANGUAGE_STORAGE_KEY) ?? window.sessionStorage?.getItem(LANGUAGE_STORAGE_KEY) ?? null;
    } catch (error) {
        try { return window.sessionStorage?.getItem(LANGUAGE_STORAGE_KEY) ?? null; } catch { return null; }
    }
}

function saveLanguage(language) {
    try {
        if (typeof window === 'undefined') return;
        window.localStorage?.setItem(LANGUAGE_STORAGE_KEY, language);
    } catch (error) {
        try {
            window.sessionStorage?.setItem(LANGUAGE_STORAGE_KEY, language);
        } catch {
            // Si el navegador bloquea storage, el idioma queda solo en memoria.
        }
    }
}

function getTranslation(key, language) {
    return key.split('.').reduce((value, part) => value?.[part], translations[language]);
}
