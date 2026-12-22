// Відмінювання числівників: 1 слово, 2 слова, 5 слів
export const plural = (n, one, few, many) => (n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many);
export const nWords = (n) => `${n} ${plural(n, 'слово', 'слова', 'слів')}`;
export const nDays = (n) => `${n} ${plural(n, 'день', 'дні', 'днів')}`;
export const nCards = (n) => `${n} ${plural(n, 'картка', 'картки', 'карток')}`;
