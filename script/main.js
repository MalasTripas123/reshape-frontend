import { initThemeEvents } from './ui/theme.js';
import { initLanguageEvents } from './ui/language.js';
import { initSearchEvents, openPlayerProfile } from './ui/search.js';
import { initPlayerEvents } from './ui/player.js';
import { initCharacterEvents, showCharacter } from './ui/character.js';
import { initMaximizerEvents } from './ui/maximizer.js';
import { initSectionNavigation } from './ui/navigation.js';
import { initPageAtmosphere } from './ui/page-atmosphere.js';
import { initAccountEvents } from './ui/account.js';
import { initPlanSharing } from './ui/plan-sharing.js';
import { currentSelectedChar } from './state.js';

export function prepareApp() {
    const account = initAccountEvents(uid => openPlayerProfile({ uid }));
    initLanguageEvents();
    return {
        account,
        start() {
            initThemeEvents();
            initPageAtmosphere();
            initSectionNavigation();
            initPlayerEvents();
            initCharacterEvents();
            initMaximizerEvents();
            initPlanSharing(() => {
                if (currentSelectedChar) showCharacter(currentSelectedChar.avatarId, false);
            });
            initSearchEvents();
            account.openInitialActions();
        },
    };
}
