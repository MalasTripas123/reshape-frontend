export function localCharacterBanner(source) {
    const match = /^https:\/\/enka\.network\/ui\/(UI_Gacha_AvatarImg_[\w-]+)\.(?:png|webp)$/.exec(source);
    return match ? `./assets/gacha-img/banners/${match[1]}.webp` : '';
}
