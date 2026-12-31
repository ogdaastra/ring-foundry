import type { MaterialName } from './materials';

/**
 * How to use each material in this game. Every claim was checked by firing
 * shots, so after a change to the simulation, check them again.
 */
export interface Tip {
  /** Where to put it, in one sentence. */
  where: string;
  /** Two or three short do's and don'ts. */
  how: string[];
  /** One quick experiment for the sandbox. */
  test: string;
}

const FAR_HUM = 'Hum fades much sooner with Deep rules ticked, so untick it for lamps and tunnels.';

export const TIPS: Record<MaterialName, Tip> = {
  core: {
    where: 'In the middle, with everything else in rings around it.',
    how: ['Watch the chain at rest. Aim for 0.8 to 1.', 'A bigger core burns more, but past 1 it starts before the squeeze arrives.', 'If a small core will not go, put mirror round it.'],
    test: 'In Even squeeze, change the core from 12 cells to 14. The chain at rest passes 1 and the squeeze drops.',
  },
  shell: {
    where: 'Between the core and the charge.',
    how: ['Use 6 to 9 cells. With 3 or fewer, the core hardly burns.', 'Past that, the extra weight makes it slower to push in.', 'It also bounces some chain particles back, so the chain at rest goes up.'],
    test: 'In Even squeeze, take the shell away and fire. Then put it back and compare.',
  },
  mirror: {
    where: 'Touching the outside of the core, under the shell.',
    how: ['About 5 cells is plenty. At 8, a 10-cell core is already past 1 at rest.', 'Do not put it outside the shell. It does far less there.', 'It lets you use a smaller core.'],
    test: 'In Mirror ring, swap the mirror and the shell round. The score nearly vanishes.',
  },
  charge: {
    where: 'The outside ring, with sparks along its outer edge.',
    how: ['It does nothing without a spark.', 'More is stronger. 20 cells is weak, 32 is good and 46 is better still.', 'Space the sparks evenly. Eight work nearly as well as 16, and 32 add almost nothing.'],
    test: 'Fire Lopsided, then Even squeeze. Only the number of sparks is different.',
  },
  fuel: {
    where: 'Touching the core, either in the very middle or as a ring just outside it.',
    how: ['It never lights by itself. Get the core burning well first.', 'More fuel gives a bigger score, as long as the core still goes.', 'Keep mirror and shell outside it to hold the squeeze.'],
    test: 'In Fuel heart, make the fuel 3 cells wide, then 8, and compare the scores.',
  },
  sponge: {
    where: 'A thin ring touching a core that is too lively.',
    how: ['Start with 1 cell. That can be enough to bring the chain at rest back under 1.', 'At 3 cells it smothers most of the burn.', 'Outside the shell it does very little.'],
    test: 'Put a 14-cell core in Even squeeze, then add 1 cell of sponge round it and watch the chain at rest.',
  },
  foam: {
    where: 'Between the core and the shell, with the charge outside. If you use mirror, that goes between core and foam.',
    how: ['It gives the shell a run-up. Start with 6 cells, because 14 is too many with Deep rules on.', 'Make the design bigger to fit it. If foam takes the place of charge, the score drops.', 'It lowers the chain at rest, because the shell sits further from the core.'],
    test: 'In Even squeeze, add 6 cells of foam under the shell and move the shell and charge outward. The score goes up a little.',
  },

  wax: {
    where: 'A ring round a lantern, as a door that opens late.',
    how: ['Use 2 to 5 cells. At 8 the lantern never lights.', 'It must be close to loud bells to melt. Far away it stays a wall.', FAR_HUM],
    test: 'Open Wax door, untick Deep rules, and try the wax at 2 cells and then 5. The thicker door opens later.',
  },
  clay: {
    where: 'Across a tunnel, where you want the hum to get through at first and then be cut off.',
    how: ['It sets slowly, so it is a door that shuts late.', 'Right next to loud bells it is too slow, and the lantern fills first.', FAR_HUM],
    test: 'In Night lamp, swap half the foam for clay. Pick the Hum view and watch it set.',
  },
  bell: {
    where: 'Touching the charge, so that the push strikes it hard.',
    how: ['2 cells ring as well as 8, so keep it thin.', 'It needs a sudden squeeze. A bell that nothing hits stays silent.', 'In a ring, the hum meets in the middle and is loudest there.'],
    test: 'In Night lamp, thin the bells to 2 cells. The lantern still lights.',
  },
  echo: {
    where: 'Walls on both sides of the path you want the hum to take.',
    how: ['2 cells work as well as 4.', 'Do not use it to hold in chain particles. They go straight through, so use mirror for that.', FAR_HUM],
    test: 'Open Whispering room, untick Deep rules and fire. Then move the lantern to another spot in the room, and it stays dark.',
  },
  lens: {
    where: 'A round piece between a bell and a lantern that is too far away.',
    how: ['Make it big. A disc 18 cells from middle to edge works, and one of 13 hardly does.', 'Round gathers the hum better than square.', FAR_HUM],
    test: 'Untick Deep rules. Strike a bell on the left, put a lantern on the right, and fire with and without a big lens between them.',
  },
  hush: {
    where: 'Between the bells and whatever should stay quiet.',
    how: ['4 cells barely help close to bells. Use about 14 to stop the hum completely.', 'Across a tunnel, 6 cells is enough.', 'It is light and soft, so it can take the place of foam.'],
    test: 'In Night lamp with Deep rules unticked, swap the foam for hush. The lantern stays dimmer.',
  },
  lantern: {
    where: 'Round a core as a lock, or anywhere you want to see how loud the hum is.',
    how: ['Round a core, use 2 or 3 cells. At 5 it holds back too much even when it is lit.', 'It needs bells nearby, or it stays dark and smothers the chain.', 'Keep it away from heat, which puts it out.'],
    test: 'Open Beacon and untick Deep rules. Fire it, then swap the bells for shell and fire again.',
  },
  lode: {
    where: 'Two or more loose pieces, with empty space between them.',
    how: ['No charge is needed. The pieces fall toward each other by themselves.', 'One piece alone goes nowhere, because it is already at the balance point.', 'Put a bell in the middle and the crash will ring it.'],
    test: 'Open Homecoming and fire. Then rub out one lodestone and see where the others meet.',
  },

  glass: {
    where: 'A wall or a lid that light has to get through, well away from any bang.',
    how: ['A blast shatters it even when it is 16 cells thick.', 'Light goes straight through, so it can cover moss or suncloth.', 'Use iron or rubber where something will hit it.'],
    test: 'Fire Four walls and pick the Bending view. Watch the glass go first.',
  },
  iron: {
    where: 'Anywhere you want a loose piece that a magnet or coil can move, or a wall that dents but holds.',
    how: ['Leave empty space round it so it can move.', 'Vinegar 12 cells away rusts it, and so does tar smoke. Keep it 24 cells off, or put chalk between.', 'It carries current, but copper wires light a filament about four times as well.'],
    test: 'Put a piece of iron 20 cells from a magnet and fire.',
  },
  rubber: {
    where: 'A wall near a bang, or a block between two wires.',
    how: ['It bends and comes back, and does not crack.', 'It will not save glass behind it. The push still gets through.', '6 cells of it stop current. 2 cells do not.'],
    test: 'Fire Four walls and compare the rubber wall with the brick one.',
  },
  brick: {
    where: 'Between something hot and something that must stay cool.',
    how: ['6 cells keep ice beside a glowing filament frozen. 2 cells let a little heat through.', 'Do not use it to stop a blast. It cracks even when it is 16 cells thick.'],
    test: 'Put ice against a glowing filament. Then slide 6 cells of brick between them.',
  },

  ice: {
    where: 'Touching whatever gets hot, such as a filament or a fire.',
    how: ['It is an easy way to see how far heat has spread.', 'Touching a filament, about a third of a thin block melts in one shot.', 'Put brick round it if you want it to last.'],
    test: 'Open Slow burn and watch which side of the ice melts first.',
  },
  water: {
    where: 'Beside burning tar, where it can boil, or under moss and yeast.',
    how: ['It gives off a little damp by itself, and far more when it boils.', 'Leave empty space for the steam, which takes much more room.', 'Put moss, yeast or salt against it to use the damp.'],
    test: 'Open Greenhouse and pick the Fumes view to see the damp spread.',
  },
  salt: {
    where: 'In a gap in a wire, as a switch that damp turns on.',
    how: ['Put water against it. Salt 12 cells away stayed dry in the test shots.', 'Water on both sides wets it much better than on one.', 'Dry, it stops the current completely.'],
    test: 'Leave a gap in a jar and stake circuit and fill it with salt. Fire it dry, then with water along both sides.',
  },
  moss: {
    where: 'Between a light and some water, close to both.',
    how: ['It needs light and damp together. With only one it hardly grows.', 'Keep the water close. Further off, it grows much less.', 'Leave empty space for it to grow into.'],
    test: 'Open Greenhouse and fire. Then rub out the filament and fire again.',
  },
  puffball: {
    where: 'Close to a small bang, with yeast just beyond it.',
    how: ['A bang bursts it all at once. A warm filament only bursts the nearest part.', 'It is soft, so do not build walls from it.', 'Its spores are what yeast likes best.'],
    test: 'Open Bakery and pick the Fumes view to see the spores fly.',
  },
  yeast: {
    where: 'Against water, or just outside a ring of puffballs.',
    how: ['Alone it does nothing.', 'Water touching it is enough to make it rise.', 'Use the swelling to push something, or to close a gap.'],
    test: 'Put yeast on top of a strip of water and fire. Then try it with no water.',
  },

  coal: {
    where: 'Against tinder, or anything else that burns.',
    how: ['Light it with tinder. A filament alone lights only part of it.', 'It burns slowly, so use it to keep something warm rather than for a quick flash.', 'Wrap it in brick to keep the heat in.'],
    test: 'Put tinder in the gap of a jar and stake circuit, with coal against it, and fire.',
  },
  tar: {
    where: 'Between tinder and whatever you want to heat.',
    how: ['It needs tinder to light. A filament on its own does not do it.', 'Once lit it is hot enough to boil water.', 'Its smoke is sour, so keep iron and copper away or add chalk.'],
    test: 'Open Slow burn, then take out the tinder and see what still burns.',
  },
  tinder: {
    where: 'In the gap of a circuit, or touching a filament, with coal or tar against it.',
    how: ['It is the match. Use it to light things that are slow to catch.', 'Touching a filament it lights. 8 cells away it does not.', 'It breaks the circuit once it has burned.'],
    test: 'Open Slow burn and fire. The current lights the tinder, and the tinder lights the rest.',
  },
  vinegar: {
    where: 'About 12 cells or less from what you want to rust.',
    how: ['It needs no spark and no heat. It starts as soon as you fire.', '24 cells away, it does nothing in a normal shot.', 'Put chalk in the way to protect one side.'],
    test: 'Open Vinegar cellar and compare the two pieces of iron.',
  },
  chalk: {
    where: 'Between vinegar, or a smoky fire, and the metal you want to keep.',
    how: ['A wall 5 cells thick kept nearby iron almost free of rust.', 'Make the wall longer than the thing it protects, because fumes drift round the ends. A short one lets a lot of rust through.', 'It gets used up, and swells as it goes.'],
    test: 'In Vinegar cellar, rub out the chalk and see how much more iron rusts.',
  },

  copper: {
    where: 'The wires from a jar to whatever you are powering, and on to a stake.',
    how: ['Make wires about 6 cells wide. At 2 cells a filament glows less than half as much.', 'A gap of 1 or 2 cells still works, but 6 cells stop the current.', 'Keep it away from vinegar.'],
    test: 'Open Greenhouse, pick the Current view, and rub out part of a wire.',
  },
  jar: {
    where: 'At the start of a circuit, with a stake at the other end.',
    how: ['Always go jar, wire, the thing you are powering, wire, stake.', 'No stake means no useful current.', 'A bigger jar hardly helps. Wider wires help more.'],
    test: 'Open Greenhouse and rub out the stake. The filament goes dark.',
  },
  filament: {
    where: 'In the gap between two copper wires.',
    how: ['Keep it short. 20 cells glows twice as well as 40.', 'Use it for light or for gentle heat. Ice, tinder and puffballs should touch it.', 'Suncloth works best within about 4 cells of it.'],
    test: 'In Greenhouse, pick the Light view, then make the filament longer and compare.',
  },
  stake: {
    where: 'At the far end of a circuit from the jar.',
    how: ['It gives the current somewhere to go. Without one, a filament fed by a jar goes dark.', 'A circuit fed by suncloth is stronger with a stake of its own.'],
    test: 'Open Greenhouse and fire. Then rub out the stake and fire again.',
  },
  coil: {
    where: 'In a circuit, with loose iron on either side.',
    how: ['It needs copper in, copper out and a stake, just like a filament.', 'It pulls in iron from at least 15 cells away.', 'Use it instead of a magnet when the pull should start later.'],
    test: 'Open Relay and pick the Pull view. The coil wakes only when the suncloth is lit.',
  },
  magnet: {
    where: 'Within about 25 cells of loose iron.',
    how: ['It needs no power. It pulls as soon as you fire.', 'At 40 cells the pull is much weaker.', 'Things hit it hard, and it can crack.'],
    test: 'Put iron 20 cells from a magnet, then 40, and see how far each piece gets.',
  },
  fuse: {
    where: 'Between two copper wires, so that a surge breaks it before anything else.',
    how: ['With copper wires on both sides it holds.', 'Straight between a big jar and a stake it blows, even when it is 12 cells wide.', 'Once blown it stays blown.'],
    test: 'Join a big jar and a big stake with a short fuse. Pick the Current view and watch it go.',
  },
  suncloth: {
    where: 'Facing a filament, about 4 cells away, and wired to whatever it should power.',
    how: ['It lets one circuit start another without touching it.', 'At 12 cells it is weak, and at 24 it does nothing.', 'Do not put solid things in the way. Glass is fine.'],
    test: 'Open Relay and move the suncloth further from the filament.',
  },
  witness: {
    where: 'Just outside a design with a core, in the gap of a separate circuit.',
    how: ['It is a switch that only a chain reaction can turn on.', 'It works anywhere near the design, even past the charge.', 'If the core never goes, it never switches.'],
    test: 'Open Witness and fire. Then rub out the core and fire again.',
  },

  ember: {
    where: 'Against burning smoulder fuel, tar or coal.',
    how: ['Make it big. A small piece wakes but its chain stays too low.', 'Surround it with smoulder fuel, so that it warms from every side.', 'A filament on its own only half wakes it.', 'Be patient. The heat takes a while to work its way in.'],
    test: 'Open Banked fire and let it run. Watch the chain climb as the core warms.',
  },
  frost: {
    where: 'In the middle, under shell and charge, just like core.',
    how: ['Make it thinner than core. 10 cells is already at the edge at rest.', 'At 8 cells it hardly burns.', 'Keep fires and filaments well away from it.'],
    test: 'In Even squeeze, make the core 10 cells and fire. Then change it to frost core and compare.',
  },
  dawn: {
    where: 'In the open between two filaments, with nothing solid in the way of the light.',
    how: ['Make it big. A disc 21 cells from middle to edge goes, and one of 15 does not.', 'Light it from both sides. One filament wakes only half of it.', 'It needs no charge.'],
    test: 'Open Daybreak and fire. Then rub out one filament and fire again.',
  },
  storm: {
    where: 'In the gap of a circuit, touching copper on both sides.',
    how: ['Put mirror round the rest of it.', 'Use a big jar, a stake and thick copper.', 'A bigger piece gives a much higher score, and it needs no charge.'],
    test: 'Open Thunderhead and fire. Then rub out the jar and see that it stays asleep.',
  },
  choir: {
    where: 'In the middle, under shell, with a ring of bells between the shell and the charge.',
    how: ['It needs bells. Without them it sleeps through the whole shot.', '3 cells of bell are enough.', 'It can be bigger than plain core, because it stays quiet until the bells ring.'],
    test: 'Open Choir loft and fire. Then swap the bells for shell and fire again.',
  },
  crystal: {
    where: 'In the middle, in place of core, under shell and charge.',
    how: ['Push it evenly. Use 8 sparks or more, because one spark ruins it.', 'Foam under the shell helps. 6 cells raised the score in the test shots.', 'Keep small bangs and flying pieces away from it.'],
    test: 'In Even squeeze, change the core to crystal and fire. Then try it with only one spark.',
  },
  bloom: {
    where: 'In the middle of a ring of puffballs, with a small charge at the edge to burst them.',
    how: ['Make it big. A disc 22 cells from middle to edge goes, and one of 14 does not.', 'Use only a little charge. It is there to burst the puffballs, not to squeeze.', 'Give it time. The spores sink in slowly.'],
    test: 'Open Late spring and fire. Then make the bloom core smaller and fire again.',
  },
  fog: {
    where: 'Touching burning tar, with ice on both sides.',
    how: ['It needs damp and fire at once. With only one it does not light.', 'The heat of the fire melts the ice, which makes the damp.', 'It needs no core and no squeeze.'],
    test: 'Put burning tar under a strip of ice, fog fuel, ice. Then swap the ice for rubber and fire again.',
  },
  gleam: {
    where: 'Touching a glowing filament.',
    how: ['It must touch. 6 cells away it gets the light but not the warmth, and does not burn.', 'It needs no core and no charge.', 'Do not use it in the dark, where plain fuel lights more easily.'],
    test: 'In Greenhouse, put gleam fuel against the filament and fire.',
  },
  thunder: {
    where: 'In the gap of a jar and stake circuit, touching copper on both sides.',
    how: ['It goes off almost at once, so use it to start things.', 'A fatter piece gives more. It does not all have to be in line with the wire.', 'Keep it out of circuits that you want to last.'],
    test: 'Fill the gap in a jar and stake circuit with thunder fuel and fire. No spark is needed.',
  },
  hymn: {
    where: 'In the middle of a ring of bells, with foam between.',
    how: ['10 cells of foam did better than 4 in the test shots.', '2 cells of bell work about as well as 4.', 'Do not put a lantern near it. It drinks the hum that the lantern needs.'],
    test: 'Open Evensong and fire. Then swap the bells for shell, and it does not light.',
  },
  smoulder: {
    where: 'Between tinder and whatever needs warming for a long time.',
    how: ['Light it with tinder. A filament on its own does not do it.', 'Use it for heat, not for score.', 'It goes very well round ember core.'],
    test: 'Put tinder in the gap of a jar and stake circuit, with smoulder fuel against it, and fire.',
  },
};
