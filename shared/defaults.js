// Default state for Gan Nahum Sports Day 2026/27
export const uid = (p = '') => p + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);

export const COMP_KEYS = ['basketball', 'dodgeball', 'pochivoli', 'tabletennis'];

const TEAM_COLORS = ['#2563eb', '#f97316', '#16a34a', '#eab308', '#db2777', '#7c3aed', '#0891b2'];
const TEAM_NAMES = ['י׳1', 'י׳2', 'י׳3', 'י׳4', 'י׳5', 'י׳6', 'י׳7+י׳8'];

function teamComp(key, extra) {
  return {
    key,
    type: 'team',
    enabled: true,
    participants: null, // null = all active teams (not yet confirmed)
    participantsConfirmed: false,
    groups: [],
    groupsConfirmed: false,
    schedulePublished: false,
    qualification: { perGroup: 2 },
    tiebreakers: ['points', 'h2h', 'diff', 'scored'],
    manualTiebreak: {},
    points: { win: 3, draw: 1, loss: 0 },
    thirdPlace: 'match', // 'match' | 'shared'
    allowDraws: false,
    placements: { confirmed: false, first: null, second: null, third: [] },
    ...extra,
  };
}

// Points a class earns in the overall ranking for its final placement in each competition.
export function defaultPlacePoints() {
  return {
    basketball: { first: 10, second: 5, third: 0 },
    pochivoli: { first: 10, second: 5, third: 0 },
    dodgeball: { first: 10, second: 6, third: 3 },
    tabletennis: { first: 10, second: 6, third: 3 },
  };
}

export const SCHEMA_VERSION = 2;

export function defaultState() {
  const teams = TEAM_NAMES.map((name, i) => ({
    id: 't' + (i + 1),
    name,
    color: TEAM_COLORS[i],
    icon: null,
    active: true,
  }));
  return {
    version: 1,
    schemaVersion: SCHEMA_VERSION,
    settings: {
      schoolName: 'בית ספר גן נחום',
      title: 'יום הספורט בית ספר גן נחום 2026/27',
      year: '2026/27',
      subtitle: 'כבוד, רוח צוות ומשחק הוגן - כולם על המגרש!',
      eventDate: '',
      startTime: '08:30',
      showCountdown: true,
      logo: null,
      banner: null,
      placePoints: defaultPlacePoints(),
      ttCount: true,
      ttCombine: true,
      overallTiebreakers: ['firsts', 'seconds', 'thirds'],
      overallManualOrder: [],
      display: { rotateSeconds: 15, showOverall: true },
    },
    teams,
    competitions: {
      basketball: teamComp('basketball', {
        name: 'כדורסל',
        icon: '🏀',
        color: '#f97316',
        playersPerTeam: 5,
        audience: 'מעורב',
        allowDraws: true,
        gameDuration: '2 מחציות × 6 דקות',
        format: 'שלב בתים ← חצי גמר ← גמר',
        scoreMode: 'free',
        requireScore: true,
        rules:
          '5 שחקנים על המגרש מכל קבוצה.\nהמשחק נמשך לפי הזמן שנקבע; הקבוצה עם מספר הנקודות הגבוה בסיום מנצחת.\nבשלב הבתים תיקו מזכה בנקודה. בשלבי הנוקאאוט אין תיקו - במקרה של שוויון משחקים הארכה / זריקת עונשין.\nעבירות ופסיקות לפי הנחיית השופט.',
      }),
      dodgeball: teamComp('dodgeball', {
        name: 'מחניים',
        icon: '🎯',
        color: '#db2777',
        playersPerTeam: 10,
        audience: 'בנות',
        allowDraws: true,
        gameDuration: 'עד פסילת כל השחקניות או לפי זמן',
        format: 'שלב בתים ← חצי גמר ← גמר',
        scoreMode: 'free',
        requireScore: false,
        rules:
          'טורניר בנות - 10 שחקניות בכל קבוצה.\nשחקנית שנפגעה בכדור עוברת ל"שבי".\nמנצחת הקבוצה שפסלה את כל שחקניות היריבה, או שנותרו לה יותר שחקניות בסיום הזמן.\nניתן להזין את מספר השחקניות שנותרו, או רק את הקבוצה המנצחת.',
      }),
      pochivoli: teamComp('pochivoli', {
        name: 'פוצ׳יבולי',
        icon: '🏐',
        color: '#16a34a',
        playersPerTeam: 6,
        audience: 'מעורב',
        gameDuration: 'מערכה אחת',
        format: 'שלב בתים ← חצי גמר ← גמר',
        scoreMode: 'target',
        target: 15,
        winBy2: false,
        requireScore: true,
        rules: 'כל משחק הוא מערכה אחת.\nהקבוצה הראשונה שמגיעה ל-15 נקודות מנצחת.\nאם מופעל "הפרש 2" - המשחק נמשך עד יתרון של 2 נקודות.',
      }),
      tabletennis: {
        key: 'tabletennis',
        type: 'individual',
        enabled: true,
        name: 'טניס שולחן',
        icon: '🏓',
        color: '#7c3aed',
        audience: 'יחידים - 2 נציגים לכל כיתה',
        gameDuration: 'משחקון אחד עד 21',
        format: 'טורניר נוקאאוט אישי (המפסיד מודח)',
        scoreMode: 'target',
        target: 21,
        winBy2: true,
        requireScore: true,
        repsPerTeam: 2,
        thirdPlace: 'match',
        players: [],
        bracket: null, // { status: 'draft'|'locked', size, createdAt }
        placements: { confirmed: false, first: null, second: null, third: [] },
        rules:
          'כל כיתה שולחת 2 נציגים.\nמשחק עד 21 נקודות, ניצחון בהפרש של 2 לפחות.\nבמצב 20-20 המשחק נמשך עד שאחד השחקנים מוביל ב-2.\nהמפסיד מודח, המנצח עולה לשלב הבא.\nבסיבוב הראשון נציגי אותה כיתה לא נפגשים.',
      },
    },
    games: [],
  };
}
