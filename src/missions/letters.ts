import type { Best } from './campaign';
import type { PersonId } from './people';

export interface Letter {
  id: string;
  from: PersonId;
  subject: string;
  date: string;
  text: string[];
  /** Arrives when this chapter opens, counted from 0. */
  chapter?: number;
  /** Arrives when this mission is finished. */
  after?: string;
}

export const LETTERS: Letter[] = [
  {
    id: 'welcome', from: 'quill', subject: 'Your first day', date: '3 November 1958', chapter: 0,
    text: [
      'Welcome to Piston Ring Works No. 6. We have never made a piston ring. If anybody in Sollen asks, they are going very well.',
      'We are the Ring Foundry. We draw layered rings, we fire them on the Pan, and we write down what happened. Across the strait the Merrow Institute does the same. Each of us does it because the other one does.',
      'Anselm Roke will teach you the chain number. Petra Lund will fire whatever you draw, and she will tell you what she thinks of it. Edvin Sack will count it.',
      'Draw carefully. Everything that goes out to the Pan has a name on it, and from today some of them will have yours.',
    ],
  },
  {
    id: 'dust', from: 'wren', subject: 'The drawing cabinet', date: '19 January 1959', after: 'crate',
    text: [
      'You will think this is nothing. I look after the archive, so I dust it, and I know what the dust looks like.',
      'Somebody has had drawer nine open. Nothing is missing. It has been put back beautifully, a little better than I do it.',
      'I have not told the Director. I am telling you because your drawings went in last, so it cannot have been you.',
    ],
  },
  {
    id: 'audit', from: 'sack', subject: 'Regarding money', date: '2 March 1959', chapter: 1,
    text: [
      'The Ministry has sent an auditor. It is me. I was already here, so it saved them the train fare.',
      'From today each drawing carries a bill. Core costs ten crowns a cell. Sparks cost forty crowns each, and I have seen people use twenty-four of them like confetti.',
      'I am not an unkind man. I simply believe a thing should cost what it is worth, and I have heard what these are worth. It is a bang, and then lunch.',
    ],
  },
  {
    id: 'clipping', from: 'wren', subject: 'Cutting from a Merrow newspaper', date: '28 May 1959', after: 'hollow',
    text: [
      '“MERROW MAKES A RING WITH NOTHING IN IT. The Institute’s chief designer, Dr. Ysolde Kane, today showed the press a core with an empty middle. Asked where the idea came from, she said it was in the post.”',
      'That is four days after ours. I checked the cabinet. Drawer nine again.',
      'I have started keeping a list of dates.',
    ],
  },
  {
    id: 'merrow', from: 'kane', subject: 'To whoever draws the rings', date: '14 June 1960', chapter: 2,
    text: [
      'You do not know me, but I know your line. You press too hard on the inside curve, and you never rub anything out. I like that in a rival.',
      'We have started putting fuel in ours. It sulks unless it is very hot and very squeezed. Dr. Roke will tell you it is lazy. He used to say that about me.',
      'I expect this letter will be opened by at least three people before you see it. Good morning to all of them.',
    ],
  },
  {
    id: 'thursdays', from: 'wren', subject: 'The list', date: '9 September 1960', after: 'race',
    text: [
      'I have eleven dates now. Every one of them is a Thursday.',
      'Petra is on the Pan on Thursdays. Sack goes to the bank. The Director takes the late train. That leaves me, you, and Dr. Roke, who stays behind to post his chess move. He has been playing somebody by letter for years. He has never once told me who is winning.',
      'I do not like where this list is going, so I have stopped adding to it.',
    ],
  },
  {
    id: 'quiet', from: 'roke', subject: 'A confession', date: '4 April 1963', chapter: 3,
    text: [
      'Tobias has shown you his list. He is a kind boy, and he left my name off it.',
      'Ysolde and I were students together. In 1954 we each saw that if one side ever got well ahead, it might be tempted to use what it had. So every Thursday I sent her our best drawing, and every Monday she sent me hers. For nine years neither of us has been more than four days in front.',
      'I told Marta this morning. She was quiet for a long time. Then she said she had known since the second Thursday, and asked who was winning the chess.',
      'Both governments have found out, and both are too embarrassed to say so. They would like to stop now. They need somebody to draw them something to sign.',
    ],
  },
  {
    id: 'museum', from: 'quill', subject: 'Your last day', date: '30 June 1963', after: 'open',
    text: [
      'It was fired this morning on the Pan, with both sides watching. It squeezed as hard as anything we ever built, and it did nothing. I have never heard so many people so pleased with nothing.',
      'The Foundry closes on Friday and opens again on Monday as a museum. Petra will do the tours. Edvin has already priced the postcards. Tobias has the keys to every drawer, and Ysolde is coming over to argue with Anselm in person.',
      'We never fired one anywhere but the Pan. Each year I hoped I would be able to write that sentence, and now I have.',
      'Keep your pencil. The board is yours whenever you want it. I am told there may be a call for piston rings.',
    ],
  },
];

/** Letters that have arrived so far, oldest first. */
export const arrived = (best: Best, open: (chapter: number) => boolean) =>
  LETTERS.filter((l) => l.after ? best(l.after) !== undefined : open(l.chapter!));

