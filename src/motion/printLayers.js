// A tool in the speaker's hand is not an extra layer on a card.
// Match the whole physical operation before excluding its tool. Keeping
// the rest of the text preserves any other layer mentioned in the clause.
export const stampOnPaper = /(?:用印章)?[在往](?:这张|一张)?(?:纸|卡片)上盖了?(?:个|一个)?章/u
const stamps = new RegExp(stampOnPaper.source,'gu')
export const printSurface = text => text.replace(stamps, phrase => phrase.replace(/^用印章/u,'用'))
