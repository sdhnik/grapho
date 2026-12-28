// Рівні самостійності С0–С5 (програма, редакція 3): скільки опори має учень у завданні.
// Переписування (С0) ніколи не є доказом самостійного письма.
export const LEVELS = [
  { n: 0, short: 'зразок перед очима', uk: 'Готовий текст' },
  { n: 1, short: 'текст із пропусками', uk: 'Текст без наголосів або з пропусками' },
  { n: 2, short: 'дано слова або початки', uk: 'Слова в початковій формі або початки речень' },
  { n: 3, short: 'лише українське речення', uk: 'Українське речення або запитання' },
  { n: 4, short: 'план і кілька фраз', uk: 'План із 3–4 пунктів і до 4 фраз' },
  { n: 5, short: 'лише умова', uk: 'Лише умова, як на іспиті' },
];

export const levelOf = (t) => t?.level ?? ({ copy: 0, diagnostic: 0, accents: 1 })[t?.kind] ?? null;
export const levelTag = (t) => { const n = levelOf(t); return n == null ? null : `С${n}`; };

// Чим користувався учень. Відповідь нічого не знижує, вона лише показує справжній рівень.
export const HELP = [
  { kind: 'none', title: 'Нічим', sub: 'лише пам’ять і те, що є в завданні' },
  { kind: 'dict', title: 'Словником', sub: 'окремі слова' },
  { kind: 'translator', title: 'Перекладачем або ШІ', sub: 'фрази чи цілі речення' },
  { kind: 'sample', title: 'Зразком', sub: 'дивлюсь на готовий текст або допомагає інша людина' },
];
export const helpTitle = (k) => HELP.find((h) => h.kind === k)?.title || null;

// Рівень із поправкою на фактичну допомогу: словник — на один нижче, перекладач — не вище С1, зразок — С0.
export function realLevel(level, help) {
  if (level == null) return null;
  if (help === 'sample') return 0;
  if (help === 'translator') return Math.min(level, 1);
  if (help === 'dict') return Math.max(0, level - 1);
  return level;
}

// Самостійна робота: лише умова (С5) і прямо вказано, що допомоги не було. Немає відповіді — не рахуємо.
export const independent = (level, help) => help === 'none' && level === 5;

// Питати про допомогу немає сенсу там, де зразок і є завданням.
export const asksHelp = (t) => !!t && !t.sample && !['copy', 'diagnostic'].includes(t.kind);
