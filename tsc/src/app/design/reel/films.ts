// The two films, beat by beat: what the voice says and what the camera does
// while it says it. Pure data, so the script route can print the narration
// with the same timings the player runs on.
//
// Targets on a page are found in its own DOM, so a camera move or a pen ring
// lands on the real element wherever the layout puts it:
//   "The race for the crown"      the smallest visible element containing that
//   "$#sort-options"              a CSS selector
//   "$#sort-options|PPG"          text inside a CSS selector
//   "Draft identity^section"      ...then its closest <section>
//   "@reload"                     (taps only) reload the page, to replay its entrance
// A camera target is the section's own header, and `pad` is the room left
// between it and whatever bar is stuck to the top of the page, so the view
// always opens on what the section is called.
// Every page is the demo league (a real league, renamed), so no real
// manager or team name is ever on screen.

import { at, type Anchor, type Timed } from './timing'

export type Cam = {
  at: Anchor
  /** Scroll so this sits `pad` px under the page's sticky bars, or a raw scrollY. */
  to?: string | number
  pad?: number
  /** Push in, around `f` (a target) or the middle of the view. */
  z?: number
  f?: string
  dur?: number
}
export type Pen = { at: Anchor; on: string; note?: string; side?: 'r' | 'l' | 't' | 'b'; until?: Anchor; pad?: number; mark?: 'ring' | 'under' }
export type Tap = { at: Anchor; on: string; choose?: string }
/** A short title over the window when a tap opens a new page (a season from
    the shelf); the caption bar takes the new page's name after it. */
export type Pop = { at: Anchor; kick: string; title: [string, string]; line?: string; show?: string }

/** The title card a page opens on: its name, a line, and what's on it.
    Items may carry their own number: "IV|The Steal Sheet". */
export type Card = { look: 'masthead' | 'contents' | 'deck' | 'track'; dek: string; items: string[] }

type Base = Timed & { id: string; name: string; ground: string; light?: boolean }

export type PageBeat = Base & {
  kind: 'page'
  url: string
  /** The address printed above the window. */
  show: string
  phone?: boolean
  kick: string
  title: [string, string]
  card: Card
  cam: Cam[]
  pens?: Pen[]
  taps?: Tap[]
  pops?: Pop[]
}

export type SceneName = 'open' | 'press' | 'phones' | 'inbox' | 'close' | 'live-open' | 'report' | 'live-close'
export type SceneBeat = Base & { kind: 'scene'; scene: SceneName }
export type Beat = PageBeat | SceneBeat

export type FilmId = 'almanac' | 'season'
export type Film = { id: FilmId; title: string; sub: string; beats: Beat[] }

const DEMO = 'thesundaychronicle.app/demo'

// ── Film one: the almanac ────────────────────────────────────────────

const almanac: Film = {
  id: 'almanac',
  title: 'The Almanac',
  sub: 'League history, from the first season to the last',
  beats: [
    {
      kind: 'scene',
      scene: 'open',
      id: 'open',
      name: 'Cold open',
      ground: '#0b1018',
      lines: [
        'Every season your league has ever played, turned into this.',
        'A front page, a record book, a trophy room, and a file on every manager.',
        "Built from your league's own history, and it grows every week of the season.",
        'This is The Sunday Chronicle.',
      ],
      lead: 300,
      tail: 1900,
    },
    {
      kind: 'scene',
      scene: 'press',
      id: 'press',
      name: 'Setting up',
      ground: '#0d141d',
      lines: [
        'Setting up takes a couple of minutes.',
        "Choose your platform. Sleeper and ESPN both work, and Sleeper finds every league you've played in from your username.",
        'Pick the league, give it a name and an address,',
        'and the Chronicle walks back through every season it has ever played and binds them into one volume.',
      ],
      tail: 3400,
    },
    {
      kind: 'page',
      id: 'front',
      name: 'The front page',
      url: '/demo/',
      show: DEMO,
      ground: '#0d131b',
      kick: 'The Almanac · Front Page',
      title: ['The Lakeside', 'League.'],
      card: {
        look: 'masthead',
        dek: 'The front of the almanac, with every chapter one click away.',
        items: ['Chapter covers', "Today's edition", 'The trophy room', 'Career accounts', 'The feud files'],
      },
      lines: [
        'What you get is an almanac for your whole league, and it opens like a newspaper.',
        'Every chapter has a cover of its own.',
        "Then today's edition: the lead story, the biggest numbers in league history, and an index to everything inside.",
        "Below that, the trophy room, every manager's career account, and the feuds.",
      ],
      taps: [
        { at: '1:cover', on: '$#dc-mq-next' },
        { at: '1$+400', on: '$#dc-mq-next' },
        { at: '2:index+1000', on: '$#dc-paper-reroll' },
      ],
      cam: [
        { at: 0, to: 0 },
        { at: '2', to: "Today's edition", dur: 1700 },
        { at: '2:lead+900', to: "Today's edition", z: 1.2, f: '$#dc-lead-headline', dur: 1200 },
        { at: '2:biggest', to: "Today's edition", z: 1.2, f: 'The record column', dur: 1200 },
        { at: '2:index', to: "Today's edition", pad: -250, z: 1, dur: 1400 },
        { at: '3', to: 'Where the hardware lives', dur: 1500 },
        { at: '3:career', to: 'The career accounts', dur: 1300 },
        { at: '3:feuds', to: 'Bad blood, notarized', dur: 1300 },
      ],
      pens: [{ at: '2:lead+1600', on: '$#dc-lead-headline', mark: 'under', until: '2:biggest' }],
    },
    {
      kind: 'page',
      id: 'standings',
      name: 'All-Time Standings',
      url: '/demo/standings',
      show: `${DEMO}/standings`,
      ground: '#efe5cf',
      light: true,
      kick: 'Chapter I · Standings',
      title: ['All-Time', 'Standings.'],
      card: {
        look: 'contents',
        dek: 'Every win, every loss, every title, ranked across seven seasons.',
        items: ['§ 01|The standings', '§ 02|The race for the crown', '§ 03|Career distinctions'],
      },
      lines: [
        'Chapter one is the standings: the table, the race for the crown, and the distinctions.',
        'Every manager who has ever played, ranked across every season, with regular season, playoff and all-time records side by side.',
        'Sort it by titles, points, playoff trips or average finish.',
        'Former members get their own table at the bottom.',
        'Then the race for the crown, year by year, and career distinctions drawn from the whole ledger: the dynasty, the regular season merchant, the drought.',
      ],
      taps: [
        { at: '2:titles', on: '$#sort-options|Championships' },
        { at: '2:average', on: '$#sort-options|Avg finish' },
        { at: '3-300', on: '$#sort-options|Win %' },
      ],
      cam: [
        { at: 0, to: 0 },
        { at: '1-500', to: 'The standings.', dur: 1500 },
        { at: '1:playoff', to: 'The standings.', z: 1.18, f: '$#standings-container', dur: 1300 },
        { at: '2-500', to: 'The standings.', z: 1, dur: 800 },
        { at: '3', to: 'Alumni.', dur: 1400 },
        { at: '4', to: 'The race for the crown', dur: 1500 },
        { at: '4:career', to: 'Career distinctions', dur: 1400 },
      ],
      pens: [
        { at: '1:all+200', on: '$#standings-container|★ 2019', note: 'every title, on the row', side: 'l', until: '2-600' },
        { at: '4:drought+100', on: 'The drought^div', mark: 'ring', pad: 6 },
      ],
    },
    {
      kind: 'page',
      id: 'manager',
      name: 'The Manager File',
      url: '/demo/managers/manager.html?id=1001',
      show: `${DEMO}/managers/marcus`,
      ground: '#0d1520',
      kick: 'Chapter II · The Society',
      title: ['The Manager', 'File.'],
      card: {
        look: 'deck',
        dek: 'One file for every manager who has ever played in the league.',
        items: ['Career numbers', 'Year by year', 'The five loudest weeks', 'The rivalry ledger', 'Draft identity'],
      },
      lines: [
        'Every manager gets a file: their numbers, their seasons, their rivals and their drafts.',
        "Titles, playoff trips, their best streak and highest score, then every season they've played, year by year.",
        'Their five loudest weeks.',
        "A head-to-head record against everyone they've ever faced.",
        'And their draft identity: who they take in round one, and the players they keep coming back to.',
      ],
      cam: [
        { at: 0, to: 0 },
        { at: '1', to: 'Career games', pad: 34, dur: 1300 },
        { at: '1:every', to: 'Year by year', dur: 1500 },
        { at: '2', to: 'The five loudest weeks', dur: 1300 },
        { at: '3', to: 'The rivalry ledger', dur: 1300 },
        { at: '3:faced', to: 'The rivalry ledger', pad: -170, dur: 1600 },
        { at: '4', to: 'Draft identity', dur: 1400 },
      ],
      pens: [
        { at: '1:highest', on: '183.7', note: 'career high', side: 'b', until: '1:every' },
        { at: '4:round+200', on: 'First-round lineage', mark: 'under', until: '4$+900' },
      ],
    },
    {
      kind: 'page',
      id: 'alltime',
      name: 'The All-Time Team',
      url: '/demo/managers/all-time',
      show: `${DEMO}/managers/all-time`,
      ground: '#0f1823',
      kick: 'Chapter II · The Society',
      title: ['The All-Time', 'Team.'],
      card: {
        look: 'deck',
        dek: 'The best season at every position, ever to play for a manager.',
        items: ['The starting seven', 'The next six', 'Every squad, ranked'],
      },
      lines: [
        'Then the All-Time Team, built from every player a manager ever drafted or started.',
        'The best season at every position, dealt out as cards, for every manager in the league.',
        'And every squad, ranked against each other.',
      ],
      taps: [{ at: '1:cards', on: '$#switchTabs|Marcus' }],
      cam: [
        { at: 0, to: 0 },
        { at: '1-400', to: 'Choose a squad', dur: 1300 },
        { at: '1:cards+400', to: '$#startersTitle', pad: 30, dur: 1400 },
        { at: '2', to: 'Every squad in the league', dur: 1500 },
      ],
    },
    {
      kind: 'page',
      id: 'vault',
      name: 'Season Archives',
      url: '/demo/seasons/',
      show: `${DEMO}/seasons`,
      ground: '#0f151d',
      kick: 'Chapter III · Seasons',
      title: ['Season', 'Archives.'],
      card: {
        look: 'track',
        dek: 'From the founding year to the present, bound and shelved.',
        items: ['The rafters', 'The bound volumes', 'The full record', 'Every season, opened'],
      },
      lines: [
        'Season Archives is every season the league has played, bound and put on the shelf.',
        'A pennant for every champion, and one bound volume for every year.',
        'Below the shelf, the full record of every season, and the final that decided it.',
        'Open any year, and the whole season is there.',
        'The champion, with their record, their points and who they beat in the final.',
        'Then the podium: first, second and third.',
        'And the final table, with how far every team finished from its seed.',
      ],
      taps: [{ at: '3:year', on: '$a.season-entry[href$="year=2024"]' }],
      pops: [{ at: '3:year+150', kick: 'Volume VI', title: ['The 2024', 'Season.'], line: 'Twelve teams, one title.', show: `${DEMO}/seasons/2024` }],
      cam: [
        { at: 0, to: 0 },
        { at: '1:bound', to: 'The bound volumes', dur: 1500 },
        { at: '2', to: 'The full record', dur: 1500 },
        { at: '2:final', to: 'The full record', z: 1.18, f: '$.entry-bout', dur: 1200 },
        { at: '3-500', to: 'The full record', z: 1, dur: 700 },
        { at: '3:year+600', to: 0, dur: 1 },
        { at: '4-200', to: 'The 2024 title', dur: 1500 },
        { at: '5-200', to: 'Top three', dur: 1300 },
        { at: '6-200', to: 'Final table', dur: 1400 },
        { at: '6:seed', to: 'Final table', z: 1.25, f: 'Den of Thieves^tr', dur: 1300 },
      ],
      tail: 1600,
    },
    {
      kind: 'page',
      id: 'records',
      name: 'The Record Book',
      url: '/demo/records',
      show: `${DEMO}/records`,
      ground: '#0d1f14',
      kick: 'Chapter V · Records',
      title: ['The Record', 'Book.'],
      card: {
        look: 'contents',
        dek: 'Every mark, every streak, every scar, in permanent ink.',
        items: ['§|The plates', 'I|Banner Hall', 'II|Ledger Desk', 'III|Weekly Wire', 'IV|The Chase', 'V|Pressure', 'VI|Streaks', 'VII|Career Ledger'],
      },
      lines: [
        'The Record Book keeps every mark the league has ever set.',
        'The biggest get a plate of their own, certified.',
        'Behind them are seven chapters: a banner for every title, the ledgers, weekly highs and lows, streaks, pressure games and careers.',
      ],
      taps: [
        { at: '1$+600', on: '$.exh-btn[aria-label="Next record"]' },
        { at: '2:streaks', on: '$.strip-tab|Streaks' },
        { at: '2:careers', on: '$.strip-tab|Career Ledger' },
      ],
      cam: [
        { at: 0, to: 0 },
        { at: '1-300', to: '$#exhibit', pad: 40, dur: 1300 },
        { at: '1:plate', to: '$#exhibit', pad: 40, z: 1.22, f: '$#exhibit', dur: 1200 },
        { at: '1$', to: '$#exhibit', pad: 40, z: 1, dur: 500 },
        { at: '2', to: '$.strip-tab|Banner Hall', pad: 8, dur: 1300 },
      ],
      pens: [{ at: '1:certified', on: 'League record', note: 'certified', side: 'l', until: '1$' }],
    },
    {
      kind: 'page',
      id: 'rivalries',
      name: 'Rivalries',
      url: '/demo/rivalries/',
      show: `${DEMO}/rivalries`,
      ground: '#0c0c0c',
      kick: 'Chapter VI · Rivalries',
      title: ['The', 'Rivalries.'],
      card: {
        look: 'deck',
        dek: 'Six feuds. Forty-seven meetings. No mercy.',
        items: ['Who leads', 'Every meeting', 'The last five', 'A file for each feud'],
      },
      lines: [
        'Rivalries are named by the commissioner, and the Chronicle keeps score.',
        'Who leads every series, how many meetings, the last five results, and a file for each feud.',
      ],
      cam: [
        { at: 0, to: 0 },
        { at: '1-700', to: 'The Crosstown Classic', pad: 44, dur: 1400 },
        { at: '1:meetings', to: 'The Hammer and the Hawk', pad: 44, dur: 1300 },
        { at: '1:five', to: 'The Hammer and the Hawk', pad: 44, z: 1.22, f: 'The Hammer and the Hawk^section', dur: 1100 },
        { at: '1:file', to: 'The Inside Job', pad: 44, z: 1, dur: 1500 },
      ],
      pens: [
        { at: '1:leads', on: 'Ethan leads', mark: 'under', until: '1:meetings' },
        { at: '1:five+500', on: 'Marcus leads', mark: 'under', until: '1:file' },
      ],
    },
    {
      kind: 'page',
      id: 'draft',
      name: 'The Draft Annual',
      url: '/demo/draft/',
      show: `${DEMO}/draft`,
      ground: '#110f0d',
      kick: 'Chapter IV · Drafts',
      title: ['The Draft', 'Annual.'],
      card: {
        look: 'contents',
        dek: 'Picks, patterns, and poor decisions.',
        items: ['I|The Board', 'II|The Record', 'III|The Drafters', 'IV|The Steal Sheet', 'V|The Report Card'],
      },
      lines: [
        'The Draft Annual is five chapters on every draft the league has ever held.',
        'Every pick from every draft, laid out as a board you can page through.',
        'It names the steals and the busts, keeps a file on how each manager drafts,',
        'and grades every draft class against every class in league history.',
      ],
      taps: [
        { at: '2:steals', on: '$.spine-tab|The Steal Sheet' },
        { at: '2:file', on: '$.spine-tab|The Drafters' },
        { at: '3:grades', on: '$.spine-tab|The Report Card' },
      ],
      cam: [
        { at: 0, to: 0 },
        { at: '1-400', to: '$.chapter.is-open .chapter-title', pad: 54, dur: 1500 },
        { at: '1:page', to: 'The full board', dur: 1500 },
        { at: '2:steals+300', to: '$.chapter.is-open .chapter-title', pad: 54, dur: 1000 },
        { at: '2:file+300', to: '$.chapter.is-open .chapter-title', pad: 54, dur: 900 },
        { at: '3:grades+300', to: '$.chapter.is-open .chapter-title', pad: 54, dur: 900 },
      ],
    },
    {
      kind: 'page',
      id: 'charts',
      name: 'The Chart Room',
      url: '/demo/managers/visualizer',
      show: `${DEMO}/managers/visualizer`,
      ground: '#121c2a',
      kick: 'Chapter II · Charts',
      title: ['The Chart', 'Room.'],
      card: {
        look: 'track',
        dek: 'Every score the league has ever posted, drawn in ink.',
        items: ['Points Race', 'Standings by Week', 'The Luck Line', 'Scores vs the Field', 'The Margins', 'The Season Quilt'],
      },
      lines: ['And the Chart Room draws every score the league has ever posted.', 'Pick a chart, pick your managers, and settle the argument.'],
      taps: [
        { at: '1:Pick', on: '$.viz-tab|The Luck Line' },
        { at: '1:managers', on: '$.viz-tab|Standings by Week' },
        { at: '1:settle', on: '$.viz-tab|The Season Quilt' },
        { at: '1$+700', on: '$.viz-tab|The Margins' },
      ],
      cam: [
        { at: 0, to: 0 },
        { at: '1-600', to: '$.viz-tab|Season', pad: 44, dur: 1300 },
      ],
      tail: 2600,
    },
    {
      kind: 'scene',
      scene: 'phones',
      id: 'phones',
      name: 'The phone edition',
      ground: '#0b1119',
      lines: ['Every page has its own phone edition, laid out for a thumb, not shrunk down from the desktop.'],
      tail: 2600,
    },
    {
      kind: 'scene',
      scene: 'inbox',
      id: 'inbox',
      name: 'The Tuesday email',
      ground: '#d8cfb9',
      light: true,
      lines: [
        "And the history doesn't stay on the shelf.",
        'Every Tuesday morning, the league gets a paper in its inbox, written from its own record book.',
        "Final scores, the marks that fell, the best starts in years, and what's coming next week.",
        'The full paper is one tap away.',
      ],
      tail: 1500,
    },
    {
      kind: 'scene',
      scene: 'close',
      id: 'close',
      name: 'Close',
      ground: '#0b1018',
      lines: ['The Sunday Chronicle.', "Your league's whole history, on the record.", 'Start yours at the Sunday Chronicle dot app.'],
      tail: 3200,
    },
  ],
}

// ── Film two: the live season ────────────────────────────────────────

const season: Film = {
  id: 'season',
  title: 'The Live Season',
  sub: 'Every week of the season, as it happens',
  beats: [
    {
      kind: 'scene',
      scene: 'live-open',
      id: 'open',
      name: 'Cold open',
      ground: '#0f1a14',
      lead: 700,
      lines: [
        'Week eight.',
        'Noah is one win away from tying the longest win streak in league history.',
        'Tyler is on pace for the most points anyone has ever scored in a season.',
        'On Sunday, they play each other.',
        'Your league app will show you the score. The Sunday Chronicle shows you everything riding on it.',
      ],
      tail: 1500,
    },
    {
      kind: 'page',
      id: 'live',
      name: 'Live home',
      url: '/demo/live/',
      show: `${DEMO}/live`,
      ground: '#121c16',
      kick: 'Live · Week 8',
      title: ['This Week', 'in LSL.'],
      card: {
        look: 'masthead',
        dek: 'Everything happening in the league this week, on one page.',
        items: ['The pulse', 'Game of the week', 'Records and milestones', 'The trade desk'],
      },
      lines: [
        'The live home is the week at a glance, all on one page.',
        'Standings, form over the last five weeks, and the power rankings, side by side.',
        "The game of the week, with both teams' form, projections and their history.",
        'Then the records in danger, the milestones coming up, and the latest trades.',
      ],
      cam: [
        { at: 0, to: 0 },
        { at: '1-300', to: 'A read on', dur: 1400 },
        { at: '1:form', to: 'A read on', z: 1.18, f: 'Form sheet^div', dur: 1100 },
        { at: '2', to: 'Featured', z: 1, dur: 1300 },
        { at: '2:form', to: 'Featured', z: 1.22, f: '$#gotw-headline', dur: 1100 },
        { at: '3', to: 'Records, milestones', z: 1, dur: 1500 },
        { at: '3:trades', to: 'Recent deals', dur: 1300 },
      ],
      pens: [{ at: '2:history', on: 'All-time H2H', mark: 'under', until: '3' }],
    },
    {
      kind: 'page',
      id: 'power',
      name: 'Power Rankings',
      url: '/demo/live/powerrank/',
      show: `${DEMO}/live/powerrank`,
      ground: '#eee3cb',
      light: true,
      kick: 'Live · Power Rank',
      title: ['Power', 'Rankings.'],
      card: {
        look: 'deck',
        dek: 'Record, points and form, scored again every week.',
        items: ['The top three', 'Week 8 rankings', 'The breakdown'],
      },
      lines: [
        'Power rankings are scored on record, points and recent form.',
        'They move every week, and each score breaks down into all three, so you can see exactly why a team sits where it does.',
      ],
      cam: [
        { at: 0, to: 0 },
        { at: '1-200', to: 'Week 8 Rankings', dur: 1400 },
        { at: '1:breaks', to: 'Week 8 Rankings', z: 1.15, f: 'Breakdown', dur: 1400 },
      ],
      pens: [{ at: '1:week', on: '$.rank-delta', note: 'moved this week', side: 'r', until: '1:breaks' }],
    },
    {
      kind: 'page',
      id: 'slate',
      name: 'Matchup Preview',
      url: '/demo/live/matchup-preview/',
      show: `${DEMO}/live/matchup-preview`,
      ground: '#0f1d17',
      kick: 'Live · Matchups',
      title: ['The', 'Slate.'],
      card: {
        look: 'track',
        dek: 'Every game this week, with a ticket for each one.',
        items: ['The main line', 'Week 8 departures', 'Pull your ticket'],
      },
      lines: [
        'The Slate posts every game of the week on a departures board.',
        "Pull your ticket for any game and you get the all-time series with your opponent, both teams' form, and a projection.",
      ],
      taps: [{ at: '1:game', on: '$#mp-hub|Open the booking' }],
      cam: [
        { at: 0, to: 0 },
        { at: '1-700', to: 'Week 8 Departures ·', dur: 1300 },
        { at: '1:game+500', to: 0, dur: 300 },
        { at: '1:form', to: 'The main line', pad: 30, dur: 1300 },
        { at: '1:projection', to: 'The main line', pad: -200, dur: 1500 },
      ],
    },
    {
      kind: 'page',
      id: 'pickems',
      name: "Pick'ems",
      url: '/demo/live/pickems/',
      show: `${DEMO}/live/pickems`,
      ground: '#1d0f1b',
      kick: "Live · Pick'ems",
      title: ['Weekly', "Pick'ems."],
      card: {
        look: 'contents',
        dek: 'One card a week, one submission each, for everyone in the league.',
        items: ['Claim your name', 'Game of the week', 'Pick every game', 'High and low scorer'],
      },
      lines: ["Pick'ems runs every week, for everyone in the league.", 'Claim your name, pick every game, and call the high and low scorer.', 'And the Tuesday paper reports who called it.'],
      taps: [
        { at: '1:Claim', on: '$select.pe-select', choose: 'Tyler' },
        { at: '1:game', on: '$.vote-btn|Highland Hawks' },
        { at: '1:game+1400', on: '$.vote-btn|Den of Thieves' },
        { at: '1:game+2100', on: '$.vote-btn|Trojan Horse' },
        { at: '1:scorer+500', on: 'Highest scorer^div', choose: 'Cold Front' },
        { at: '2:Tuesday', on: 'Lowest scorer^div', choose: 'Old Glory' },
      ],
      cam: [
        { at: 0, to: 0 },
        { at: '1:pick', to: 'Game of the Week', dur: 1000 },
        { at: '1:game+300', to: '$.vote-btn|Highland Hawks', pad: 90, dur: 800 },
        { at: '1:low', to: 'Highest scorer', pad: 200, dur: 1000 },
      ],
    },
    {
      kind: 'page',
      id: 'watch',
      name: 'Records Watch',
      url: '/demo/live/records-watch/',
      show: `${DEMO}/live/records-watch`,
      ground: '#160f12',
      kick: 'Live · Records',
      title: ['Records', 'Watch.'],
      card: {
        look: 'deck',
        dek: 'Every all-time mark in play, tracked week by week.',
        items: ['Broken', 'On the brink', 'On pace', 'Just missed'],
      },
      lines: ["Records Watch follows every all-time mark that's in play this season.", "What's already fallen, who's on the brink, who's on pace, and who just missed."],
      cam: [
        { at: 0, to: 0 },
        { at: '1-500', to: 'Records broken', dur: 1300 },
        { at: '1:brink', to: 'On the brink', dur: 1300 },
        { at: '1:pace', to: 'On pace', dur: 1300 },
        { at: '1:missed', to: 'Records broken', z: 1.3, f: 'Just missed', dur: 1300 },
      ],
      pens: [{ at: '1:fallen+300', on: '168.4', note: 'new league high', side: 'r', until: '1:brink' }],
    },
    {
      kind: 'page',
      id: 'milestones',
      name: 'Milestones',
      url: '/demo/live/milestones/',
      show: `${DEMO}/live/milestones`,
      ground: '#1a1224',
      kick: 'Live · Milestones',
      title: ['Milestone', 'Tracker.'],
      card: {
        look: 'track',
        dek: 'Career wins, points and streaks, the week they happen.',
        items: ['Just achieved', 'One game away', 'On the horizon'],
      },
      lines: ["Milestones catch the personal marks the record book doesn't keep.", "A hundredth win, ten thousand career points, five straight playoff trips, and who's one game away."],
      cam: [
        { at: 0, to: 0 },
        { at: '1-500', to: 'Just Achieved', dur: 1400 },
        { at: '1:one', to: 'One Game Away', dur: 1300 },
      ],
      pens: [{ at: '1:hundredth', on: '100th career win', mark: 'under', until: '1:one' }],
    },
    {
      kind: 'page',
      id: 'coach',
      name: 'Best Coach',
      url: '/demo/live/best-coach/',
      show: `${DEMO}/live/best-coach`,
      ground: '#1e2b24',
      kick: 'Live · Coaching',
      title: ['Best', 'Coach.'],
      card: {
        look: 'deck',
        dek: 'Who left points on the bench?',
        items: ['Season standings', 'Worst single weeks', 'Perfect rosters'],
      },
      lines: ['Best Coach checks every lineup against the best one you could have set.', 'And it keeps a list of the worst weeks left on the bench, and the perfect ones.'],
      cam: [
        { at: 0, to: 0 },
        { at: '1-500', to: 'The best and worst slates', dur: 1500 },
      ],
      pens: [
        { at: '1:worst', on: 'Worst single weeks', mark: 'under', until: '1:perfect' },
        { at: '1:perfect', on: 'Perfect rosters', mark: 'under' },
      ],
    },
    {
      kind: 'page',
      id: 'dna',
      name: 'Manager DNA',
      url: '/demo/live/manager-dna/',
      show: `${DEMO}/live/manager-dna`,
      ground: '#0c1222',
      kick: 'Live · DNA',
      title: ['Manager', 'DNA.'],
      card: {
        look: 'contents',
        dek: 'Every lineup, trade and pick, read for patterns.',
        items: ['§ I|The archetype spread', '§ II|Specimen sheets', '§ III|Doppelgängers', '§ IV|The genome map'],
      },
      lines: ['Manager DNA reads every lineup, trade and draft pick, and sorts the league into types.', 'The Trade Hawk, the Steady Hand, the Cardiac Kid. It even finds who plays like who.'],
      cam: [
        { at: 0, to: 0 },
        { at: '1-500', to: 'The archetype spread', dur: 1400 },
        { at: '1:Trade', to: 'The archetype spread', z: 1.2, f: 'Trade Hawk', dur: 1100 },
        { at: '1:finds', to: 'Same strand', z: 1, dur: 1500 },
      ],
      pens: [{ at: '1:plays', on: 'Tyler ≈ Ethan', mark: 'ring', until: '1$+1000' }],
    },
    {
      kind: 'page',
      phone: true,
      id: 'weekly',
      name: 'The Weekly',
      url: '/demo-m/live/weekly/',
      show: `${DEMO}/live/weekly`,
      ground: '#0b0f17',
      kick: 'On Your Phone · Night Edition',
      title: ['The', 'Weekly.'],
      card: {
        look: 'contents',
        dek: 'Everything worth checking before Sunday, on one page.',
        items: ['Your week', 'The board', 'Pecking order', 'The wire', 'The record room'],
      },
      lines: ['The Weekly puts the whole week on one page, made for the phone.', "Claim your name and it leads with what's yours: your game, your picks and where you stand."],
      taps: [{ at: '1:claim', on: '$select', choose: 'Tyler' }],
      cam: [
        { at: 0, to: 0 },
        { at: '1:leads', to: 0, dur: 600 },
        { at: '1:game', to: 420, dur: 1400 },
        { at: '1:stand', to: 1100, dur: 1800 },
      ],
      tail: 1600,
    },
    {
      kind: 'page',
      id: 'recap',
      name: 'The Weekly Recap',
      url: '/leagues/demo/recap/2026/4/',
      show: 'thesundaychronicle.app/leagues/demo/recap',
      ground: '#d8cfb9',
      light: true,
      kick: 'Every Tuesday',
      title: ['The Week 4', 'Paper.'],
      card: {
        look: 'masthead',
        dek: "Written every Tuesday morning from the league's whole history.",
        items: ['The games', 'The standings', 'The record book', 'Over and under', 'Who called it', 'Trades'],
      },
      lines: [
        'Every Tuesday, the week gets written up as a newspaper.',
        'A lead story, a write-up for every game, and the standings with playoff odds.',
        'The record book, measured against every season the league has played.',
        "Who beat their projection, who called it in pick'ems, and every trade, explained.",
        'Anyone in the league can join the mailing list, and it lands in their inbox.',
      ],
      cam: [
        { at: 0, to: 0 },
        { at: '1:write', to: '$h2|The Games', pad: 40, dur: 1500 },
        { at: '1:standings', to: '$h2|The Standings', pad: 40, dur: 1300 },
        { at: '2', to: '$h2|The Record Book', pad: 40, dur: 1300 },
        { at: '3', to: '$h2|Over and Under', pad: 40, dur: 1200 },
        { at: '3:called', to: '$h2|Who Called It', pad: 40, dur: 1000 },
        { at: '3:trade', to: '$h2|Trades', pad: 40, dur: 1100 },
        { at: '4', to: '$h2|A paper like this', pad: 40, dur: 1500 },
      ],
      pens: [{ at: '2:every', on: '$section|in league history', mark: 'under', until: '3' }],
    },
    {
      kind: 'scene',
      scene: 'report',
      id: 'report',
      name: 'The Progress Report',
      ground: '#e8e0cc',
      light: true,
      lines: [
        'After weeks four, six, nine, eleven and thirteen, a Progress Report goes out on Thursday.',
        'Playoff odds for every team and how they moved, the biggest game next week, and a report card for every manager.',
      ],
      tail: 1800,
    },
    {
      kind: 'page',
      id: 'cup',
      name: 'The League Cup',
      url: '/leagues/demo/cup/?reveal=1',
      show: 'thesundaychronicle.app/leagues/demo/cup',
      ground: '#0d2a1f',
      kick: 'Midseason · Weeks 8 to 11',
      title: ['The League', 'Cup.'],
      card: {
        look: 'track',
        dek: 'Twelve teams, one round a week, decided by your real scores.',
        items: ['Round one', 'Quarterfinals', 'Semifinals', 'The final'],
      },
      lines: [
        'And midseason, the League Cup: a knockout tournament inside the regular season.',
        'Whatever you score that week is your Cup score, and every round is revealed like this.',
        'Then you pick every game, play the bracket challenge, and collect stamps for calling the upset.',
      ],
      taps: [
        { at: '1:score', on: '@reload' },
        { at: '2:play', on: 'Pick the semifinals' },
      ],
      cam: [
        { at: 0, to: 0 },
        { at: '2:play+600', to: '$h2|Semifinals', pad: 30, dur: 1200 },
        { at: '2:bracket', to: '$h3|Bracket Challenge', pad: 30, dur: 1200 },
        { at: '2:stamps', to: '$h3|Stamps', pad: 30, dur: 1200 },
      ],
      tail: 1600,
    },
    {
      kind: 'page',
      id: 'hall',
      name: 'Cup Hall of Fame',
      url: '/leagues/demo/cup/hall/',
      show: 'thesundaychronicle.app/leagues/demo/cup/hall',
      ground: '#10281e',
      kick: 'The League Cup',
      title: ['Hall of', 'Fame.'],
      card: {
        look: 'deck',
        dek: 'Every Cup, every champion, every record.',
        items: ['Champions', 'Managers', 'Records', 'Challenge', 'Stamps'],
      },
      lines: ['Every Cup is kept in its own Hall of Fame.', 'A plate for every champion, with the managers, the records and the stamps from every year.'],
      taps: [
        { at: '1:managers', on: '$button|Managers' },
        { at: '1:records', on: '$button|Records' },
        { at: '1:stamps', on: '$button|Stamps' },
      ],
      cam: [
        { at: 0, to: 0 },
        { at: '1-400', to: '$button|Champions', pad: 30, dur: 1400 },
      ],
      tail: 1800,
    },
    {
      kind: 'scene',
      scene: 'live-close',
      id: 'close',
      name: 'Close',
      ground: '#0b1018',
      lines: ['The Sunday Chronicle.', 'Your league, every week, on the record.', 'Start yours at the Sunday Chronicle dot app.'],
      tail: 3200,
    },
  ],
}

export const FILMS: Record<FilmId, Film> = { almanac, season }

/** Every anchor in a film that doesn't resolve, for the script route to flag. */
export function badAnchors(film: Film): string[] {
  const out: string[] = []
  for (const b of film.beats) {
    if (b.kind !== 'page') continue
    for (const a of [...b.cam.map((c) => c.at), ...(b.pens ?? []).flatMap((p) => [p.at, p.until]), ...(b.taps ?? []).map((t) => t.at)]) {
      if (a == null) continue
      try {
        at(b, a)
      } catch (e) {
        out.push(`${b.id}: ${(e as Error).message}`)
      }
    }
  }
  return out
}
