/**
 * The words of the history halls. Everything here is real history, unlike the
 * rest of the game, so each exhibit names where its facts come from. All sources
 * were read on 31 December 2026. Keep this to history: no technical detail about
 * how any weapon works.
 */
export type HallId = 'standoff' | 'cost' | 'back';

export interface Source { name: string; url: string }

export interface Exhibit {
  id: string;
  hall: HallId;
  title: string;
  when: string;
  /** What stands in the room, for people who cannot see it. */
  shows: string;
  text: string[];
  sources: Source[];
}

export interface Hall { id: HallId; title: string; intro: string }

export const HALLS: Hall[] = [
  { id: 'standoff', title: 'The long standoff', intro: 'The Cold War lasted more than forty years. These seven things are about how it felt to live in it, and how close it came.' },
  { id: 'cost', title: 'What it cost', intro: 'Nuclear weapons were used on two cities, and tested on the homelands of many more people. This hall is about them.' },
  { id: 'back', title: 'Turning back', intro: 'None of this was undone by itself. Scientists, diplomats, campaigners and parents pushed for every step.' },
];

const HIROSHIMA: Source = { name: 'City of Hiroshima', url: 'https://www.city.hiroshima.lg.jp/english/peace/1029875/1010074.html' };
const FAS: Source = { name: 'Federation of American Scientists', url: 'https://fas.org/initiative/status-world-nuclear-forces/' };
const TALLY: Source = { name: 'Arms Control Association, Nuclear Testing Tally', url: 'https://www.armscontrol.org/factsheets/nucleartesttally' };
const INF: Source = { name: 'Arms Control Association, INF Treaty', url: 'https://www.armscontrol.org/factsheets/intermediate-range-nuclear-forces-inf-treaty-glance' };

/** Warheads in the world's military stockpiles, for the columns in the first hall. */
export const STOCKPILES: [year: number, warheads: number][] = [
  [1945, 2], [1955, 2632], [1965, 37591], [1975, 47642], [1985, 62924], [1995, 30114], [2005, 16387], [2015, 10176], [2020, 9360],
];

/** Nuclear tests by country, for the wall of dots in the last hall. */
export const TESTS: [country: string, tests: number][] = [
  ['United States', 1030], ['Soviet Union', 715], ['France', 210], ['United Kingdom', 45], ['China', 45], ['North Korea', 6], ['India', 3], ['Pakistan', 2],
];

export const EXHIBITS: Exhibit[] = [
  {
    id: 'sputnik', hall: 'standoff', title: 'The beep', when: '4 October 1957',
    shows: 'A polished metal ball the size of a beach ball, with four long aerials, hanging from the ceiling.',
    text: [
      'Sputnik 1 was the first thing people ever put into orbit. The Soviet Union launched it on 4 October 1957. It was 58 centimetres across, weighed 83.6 kilograms, and went round the Earth in about 98 minutes.',
      'It did almost nothing but beep. That was enough to start the space race, because a rocket that could reach orbit could also reach another continent.',
    ],
    sources: [{ name: 'NASA History', url: 'https://www.nasa.gov/history/sputnik/index.html' }],
  },
  {
    id: 'desk', hall: 'standoff', title: 'Under the desk', when: '1951 to 1952',
    shows: 'A small wooden school desk and chair, with a poster of a turtle on the wall behind.',
    text: [
      'Duck and Cover was a short film for American schoolchildren, paid for by the Federal Civil Defense Administration and released in January 1952. A cartoon turtle called Bert showed them how to drop down and cover their heads.',
      'Many people who grew up then still remember the drills. The Library of Congress added the film to the National Film Registry in 2004.',
    ],
    sources: [
      { name: 'Library of Congress', url: 'https://memory.loc.gov/item/2022604365/' },
      { name: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Duck_and_Cover_(film)' },
    ],
  },
  {
    id: 'columns', hall: 'standoff', title: 'Counting up', when: '1945 to 2020',
    shows: 'Nine red columns, one for every ten years or so. They climb from almost nothing in 1945 to taller than a person in 1985, then fall.',
    text: [
      'Each column is the number of warheads in the world’s military stockpiles that year. In 1945 there were 2. In 1985 there were 62,924. In 2020 there were 9,360.',
      'Counts that include retired warheads are higher. On that count the peak was about 70,300 in 1986, and about 12,000 were left at the start of 2026, held by nine countries. The United States and Russia have about 86 percent of them.',
    ],
    sources: [{ name: 'Atomic Archive, from the Nuclear Notebook', url: 'https://www.atomicarchive.com/almanac/stockpiles.html' }, FAS],
  },
  {
    id: 'wall', hall: 'standoff', title: 'Two pieces of wall', when: '13 August 1961 to 9 November 1989',
    shows: 'Two tall slabs of concrete with a gap between them. One side is covered in paint, the other is bare.',
    text: [
      'East Germany closed the border through Berlin on 13 August 1961, and what began as wire became a concrete wall. It split streets, families and a whole city for 28 years. About 140 people died trying to cross it.',
      'It opened on the night of 9 November 1989, after weeks of protest. People climbed on top of it and began to take it apart by hand.',
    ],
    sources: [{ name: 'Imperial War Museums', url: 'https://www.iwm.org.uk/history/what-was-the-berlin-wall-and-how-did-it-fall' }],
  },
  {
    id: 'submarine', hall: 'standoff', title: 'The man who said wait', when: '27 October 1962',
    shows: 'A model submarine in a glass case.',
    text: [
      'At the height of the Cuban Missile Crisis, American ships dropped depth charges to force the Soviet submarine B-59 to the surface. On board it was stiflingly hot, the batteries were almost flat, and nobody knew whether war had begun. Its captain came close to ordering a nuclear torpedo fired.',
      'Vasili Arkhipov, an officer on the same boat, argued that there was no war yet. The submarine surfaced instead. The story was secret for decades and rests on a few people’s memories, so details differ.',
    ],
    sources: [{ name: 'Naval History magazine, US Naval Institute', url: 'https://www.usni.org/magazines/naval-history/2021/june/black-saturday-declassified' }],
  },
  {
    id: 'alarm', hall: 'standoff', title: 'Five dots', when: '26 September 1983',
    shows: 'A grey control desk with a round green screen. Five dots blink on it.',
    text: [
      'Lieutenant Colonel Stanislav Petrov was on duty when the Soviet early warning system reported five American missiles on their way. He was supposed to pass the alarm up. He judged that a real attack would not begin with only five, and called it false.',
      'He was right. The satellites had mistaken sunlight on clouds for missiles. He was reprimanded over his paperwork, and the world did not hear of it until after the Soviet Union had gone.',
    ],
    sources: [{ name: 'Arms Control Today', url: 'https://www.armscontrol.org/act/2017-10/news-briefs/man-who-saved-world-dies-77' }],
  },
  {
    id: 'clock', hall: 'standoff', title: 'Nearly midnight', when: '1947 to today',
    shows: 'A large white clock on the wall. Its hands stand just before twelve.',
    text: [
      'The Bulletin of the Atomic Scientists uses a clock to say how near it thinks people are to destroying their world. Midnight is the end. It is a judgement, not a measurement.',
      'On 27 January 2026 it was moved from 89 to 85 seconds to midnight, the closest it has ever been. The reasons given included growing nuclear danger, climate change and new technology.',
    ],
    sources: [{ name: 'Bulletin of the Atomic Scientists', url: 'https://thebulletin.org/2026/01/press-release-it-is-85-seconds-to-midnight/' }, { name: 'Al Jazeera', url: 'https://aljazeera.com/news/2026/1/28/symbolic-doomsday-clock-moves-closer-to-midnight-amid-catastrophic-risks' }],
  },

  {
    id: 'lanterns', hall: 'cost', title: 'Hiroshima and Nagasaki', when: '6 and 9 August 1945',
    shows: 'A long pool of black water in a dark hall. 210 small paper lanterns float on it, and each stands for a thousand people.',
    text: [
      'The United States dropped an atomic bomb on Hiroshima on 6 August 1945, and another on Nagasaki three days later. Most of the people there were civilians.',
      'Nobody knows exactly how many died. The city of Hiroshima estimates about 140,000 by the end of 1945. A 1977 study put Nagasaki at about 70,000. American estimates from the 1940s were lower, about 110,000 for both cities together.',
      'There are 210 lanterns here. Each one stands for a thousand people. In Hiroshima, people float lanterns on the river every August.',
    ],
    sources: [HIROSHIMA, { name: 'Hiroshima Peace Media Center, on the lanterns', url: 'https://www.hiroshimapeacemedia.jp/?p=123017' }, { name: 'Bulletin of the Atomic Scientists, Counting the dead', url: 'https://thebulletin.org/2020/08/counting-the-dead-at-hiroshima-and-nagasaki/' }],
  },
  {
    id: 'cranes', hall: 'cost', title: 'Sadako’s cranes', when: '1945 to 1955',
    shows: 'Hundreds of folded paper cranes in many colours, hanging in long strings.',
    text: [
      'Sadako Sasaki was two when the bomb fell on Hiroshima. She seemed unhurt. Nine years later she fell ill, and in February 1955 doctors found that she had leukaemia. In hospital she folded paper cranes, believing they would help her get better. She died on 25 October 1955, at twelve.',
      'Money from all over Japan paid for the Children’s Peace Monument in Hiroshima. About ten million paper cranes are sent there every year.',
    ],
    sources: [{ name: 'City of Hiroshima', url: 'https://www.city.hiroshima.lg.jp/english/peace/1033408/1009685.html' }],
  },
  {
    id: 'atoll', hall: 'cost', title: 'The Marshall Islands', when: '1946 to 1958',
    shows: 'A model of a ring of low green islands round a lagoon, with an outrigger canoe.',
    text: [
      'The United States exploded 67 nuclear devices at Bikini and Enewetak atolls. The 167 people of Bikini were moved away before the first tests. Some went home in 1972 and had to leave again in 1978, because the radiation in their bodies was too high.',
      'On 1 March 1954 the test called Castle Bravo was the largest the United States ever made. Fallout came down on the people of Rongelap about five hours later. They were not moved for two days, and many had burns and radiation sickness. They went back in 1957, and left again in 1985 because the atoll was still contaminated.',
    ],
    sources: [
      { name: 'US National Park Service', url: 'https://www.nps.gov/articles/000/marshall-islands.htm' },
      { name: 'Atomic Heritage Foundation, Marshall Islands', url: 'https://ahf.nuclearmuseum.org/ahf/location/marshall-islands/' },
    ],
  },
  {
    id: 'boat', hall: 'cost', title: 'The Lucky Dragon', when: '1 March 1954',
    shows: 'A model of a small wooden fishing boat in a glass case.',
    text: [
      'The Lucky Dragon No. 5 was a Japanese fishing boat with a crew of 23. The Castle Bravo test caught them at sea, and white ash fell on them and their catch. Most were in hospital soon after they got home.',
      'Aikichi Kuboyama, the chief radio operator, died on 23 September 1954. Doctors have argued since about the exact cause. All Japan followed his illness in the news, and the first world conference against atomic and hydrogen bombs met in 1955.',
    ],
    sources: [
      { name: 'Bulletin of the Atomic Scientists', url: 'https://thebulletin.org/2018/02/how-the-unlucky-lucky-dragon-birthed-an-era-of-nuclear-fear/' },
      { name: 'Atomic Heritage Foundation, Castle Bravo', url: 'https://ahf.nuclearmuseum.org/ahf/history/castle-bravo/' },
      { name: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Lucky_dragon' },
    ],
  },
  {
    id: 'steppe', hall: 'cost', title: 'The Polygon', when: '1949 to 1991',
    shows: 'A round of dry grassland with a single yurt on it.',
    text: [
      'The Soviet Union exploded 456 nuclear devices on the steppe near Semipalatinsk, now Semey, in Kazakhstan. The first was on 29 August 1949. By the official estimate, about a million people lived where the radiation reached. Health studies made there in the 1960s are still secret.',
      'Kazakhstan closed the site on 29 August 1991. The United Nations now marks 29 August as the International Day against Nuclear Tests.',
    ],
    sources: [{ name: 'UN News', url: 'https://news.un.org/en/story/2019/08/1045221' }],
  },
  {
    id: 'maralinga', hall: 'cost', title: 'Maralinga', when: '1952 to 2009',
    shows: 'A low bed of red earth with a wire fence across it.',
    text: [
      'Britain carried out 12 major nuclear tests and about 200 smaller trials in Australia between 1952 and 1963, many of them at Maralinga, on Aboriginal land. The people whose land it was were kept from their food and water there for more than 30 years. In 1957 the Milpuddie family was found camping beside a bomb crater.',
      'An Australian Royal Commission reported in 1985 that the site needed cleaning and the people deserved compensation. The land was formally returned to the Tjarutja people in 2009.',
    ],
    sources: [{ name: 'National Museum of Australia', url: 'https://www.nma.gov.au/defining-moments/resources/maralinga' }],
  },
  {
    id: 'downwind', hall: 'cost', title: 'Downwind', when: '1951 to today',
    shows: 'A small farm windmill, turning slowly, with a letterbox beside it.',
    text: [
      'A hundred nuclear devices were set off above ground at the Nevada Test Site, most of them between 1951 and 1957. The wind carried the dust over towns and farms in Nevada, Utah and Arizona. The people there call themselves downwinders.',
      'In 1990 the United States passed a law to compensate some of them. By April 2018 it had approved 34,372 claims, worth more than 2.2 billion dollars. The law was renewed in July 2025, and claims can be made until the end of 2027.',
    ],
    sources: [
      { name: 'Atomic Heritage Foundation, Downwinders', url: 'https://ahf.nuclearmuseum.org/ahf/history/nevada-test-site-downwinders/' },
      { name: 'US Department of Justice', url: 'https://www.justice.gov/civil/reca' },
    ],
  },
  {
    id: 'witness', hall: 'cost', title: 'The people who told us', when: '1956 to today',
    shows: 'Two empty chairs and a microphone in a pool of light.',
    text: [
      'People who lived through the bombings are called hibakusha. In 1956 their local groups joined with victims of the Pacific tests to form Nihon Hidankyo. For decades its members have travelled the world to say what happened to them.',
      'In 2024 they were given the Nobel Peace Prize, “for demonstrating through witness testimony that nuclear weapons must never be used again”.',
    ],
    sources: [{ name: 'The Nobel Prize', url: 'https://www.nobelprize.org/prizes/peace/2024/nihon-hidankyo/facts/' }],
  },

  {
    id: 'teeth', hall: 'back', title: 'Three hundred thousand milk teeth', when: '1959 to 1970',
    shows: 'A glass-topped cabinet with rows of small teeth, each on its own card.',
    text: [
      'Scientists and parents in St. Louis asked children to send in their baby teeth. Dr. Louise Reiss ran the survey. By 1970 it had collected almost 300,000 teeth.',
      'They showed that strontium-90, a radioactive material from bomb tests, was building up in children’s bodies. In children born between 1945 and 1965 it rose about a hundredfold, and it went up and down with the testing.',
    ],
    sources: [{ name: 'Washington University, Becker Medical Library', url: 'https://beckerexhibits.wustl.edu/dental/articles/babytooth.html' }],
  },
  {
    id: 'hotline', hall: 'back', title: 'The line that was never a telephone', when: '30 August 1963',
    shows: 'A teleprinter on a desk, with paper coming out of it.',
    text: [
      'During the Cuban Missile Crisis a message between Washington and Moscow could take up to 12 hours. Afterwards they agreed on a direct line, for use in time of emergency.',
      'It was never a red telephone. It was a pair of teleprinters, and the American one stood in the Pentagon. The first test message from Washington was “The quick brown fox jumped over the lazy dog’s back 1234567890”.',
    ],
    sources: [{ name: 'Smithsonian magazine', url: 'https://www.smithsonianmag.com/history/there-never-was-such-a-thing-as-a-red-phone-in-the-white-house-1129598/' }],
  },
  {
    id: 'testban', hall: 'back', title: 'Out of the air', when: '5 August 1963',
    shows: 'A table with a green cloth, three folders, three pens and a globe.',
    text: [
      'The United States, the Soviet Union and the United Kingdom signed the Limited Test Ban Treaty in Moscow on 5 August 1963. It came into force on 10 October. It banned nuclear tests in the air, in space and under water.',
      'It did not ban tests underground, and those went on for decades. But it ended most of the fallout that had been drifting round the world.',
    ],
    sources: [{ name: 'US National Archives', url: 'https://www.archives.gov/milestone-documents/test-ban-treaty' }],
  },
  {
    id: 'npt', hall: 'back', title: 'One rod for each country', when: '1968 to today',
    shows: '191 thin brass rods standing in rings on a dark base.',
    text: [
      'The Non-Proliferation Treaty was opened for signing in 1968 and came into force in 1970. Countries without nuclear weapons promise not to get them, countries that have them promise to work towards giving them up, and inspectors check nuclear material. 191 states have joined.',
      'It is under strain. In May 2026 its review conference ended without an agreed text, for the third time in a row.',
    ],
    sources: [
      { name: 'UN Office for Disarmament Affairs', url: 'https://disarmament.unoda.org/en/our-work/weapons-mass-destruction/nuclear-weapons/treaty-non-proliferation-nuclear-weapons' },
      { name: 'UN News', url: 'https://news.un.org/en/story/2026/05/1167580' },
    ],
  },
  {
    id: 'fence', hall: 'back', title: 'The fence at Greenham', when: '1981 to 2000',
    shows: 'A length of wire fence with ribbons and paper flowers tied to it, and a hole cut in the wire.',
    text: [
      'In 1981 a group of women walked from Cardiff to the Greenham Common air base in England, to protest against American cruise missiles being kept there. They stayed. In December 1982 more than 30,000 women held hands around the whole base.',
      'The missiles came in 1983 and were gone by 1991, under a treaty between the United States and the Soviet Union. The last women left the camp in 2000.',
    ],
    sources: [{ name: 'Imperial War Museums', url: 'https://www.iwm.org.uk/history/the-women-who-took-on-the-british-governments-nuclear-programme' }],
  },
  {
    id: 'cut', hall: 'back', title: 'Cut in half', when: '1985 to 2019',
    shows: 'A missile casing, empty, sawn into two pieces.',
    text: [
      'In Geneva in 1985 Ronald Reagan and Mikhail Gorbachev agreed “that a nuclear war cannot be won and must never be fought”. On 8 December 1987 they signed the INF Treaty, which banned a whole class of missile based on land.',
      'By June 1991 the two sides had destroyed 2,692 missiles, and each let the other’s inspectors come and look. The United States left the treaty in August 2019, and it ended.',
    ],
    sources: [INF, { name: 'Ronald Reagan Presidential Library', url: 'https://www.reaganlibrary.gov/research/speeches/112185a' }],
  },
  {
    id: 'six', hall: 'back', title: 'Six empty stands', when: '1989 to 1993',
    shows: 'Six small stands in a row with nothing on them.',
    text: [
      'South Africa built six nuclear weapons in secret. Then it took them apart. President F. W. de Klerk ordered them destroyed in February 1990, the country joined the Non-Proliferation Treaty in 1991, and he told Parliament about it on 24 March 1993.',
      'Inspectors from the International Atomic Energy Agency went to check, and confirmed that the programme was gone.',
    ],
    sources: [
      { name: 'Nuclear Threat Initiative', url: 'https://nti.org/?p=21366' },
      { name: 'South African History Online', url: 'https://sahistory.org.za/nr/article/dismantlement-south-africas-nuclear-weapons' },
    ],
  },
  {
    id: 'listening', hall: 'back', title: 'Listening for the next one', when: '1996 to today',
    shows: 'A drum recorder with a pen drawing a trembling line, in front of a wall of 2,056 dots.',
    text: [
      'There have been 2,056 nuclear tests since 1945, and each dot on this wall is one of them. The Comprehensive Test Ban Treaty, opened for signing on 24 September 1996, would forbid them all. Nine countries still have to ratify it before it can come into force.',
      'Its listening network already works. It is planned to have 337 stations and laboratories, which listen to the ground, the sea and the air, and sniff for radioactive dust. The last known test was made by North Korea on 3 September 2017.',
    ],
    sources: [TALLY, { name: 'CTBTO', url: 'https://www.ctbto.org/resources/information-material/frequently-asked-questions' }],
  },
  {
    id: 'today', hall: 'back', title: 'The page we are on', when: 'Now',
    shows: 'A writing desk by a bright window, with an open book. The left page is full. The right page is blank.',
    text: [
      'New START, the last treaty that limited how many long-range nuclear weapons the United States and Russia could deploy, expired on 5 February 2026. The Treaty on the Prohibition of Nuclear Weapons has been in force since 2021. By late 2025, 74 states had joined it fully, but none of them has nuclear weapons.',
      'There are about a sixth as many warheads now as there were in 1986. People did that, and they did it on purpose.',
    ],
    sources: [
      { name: 'Arms Control Today, New START', url: 'https://www.armscontrol.org/act/2026-03/news/new-start-expires-us-urges-modernized-treaty' },
      { name: 'Arms Control Today, ban treaty', url: 'https://www.armscontrol.org/act/2025-11/news-briefs/nuclear-ban-treaty-crosses-majority-threshold' },
      FAS,
    ],
  },
];
