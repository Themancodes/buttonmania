import { randomInt } from 'node:crypto';
import type { Lang } from '../shared/types.ts';

const list = (text: string) => text.trim().split(/\s+/);

export const WORDS = {
  en: {
    nouns: list(`squirrel otter panda koala penguin dolphin turtle rabbit hedgehog raccoon badger beaver ferret hamster
      kitten puppy pony zebra giraffe hippo rhino elephant camel llama alpaca moose reindeer bison buffalo gazelle tiger lion
      leopard cheetah panther jaguar lynx wolf coyote bear walrus seal whale narwhal shark octopus squid lobster crab shrimp
      starfish seahorse jellyfish oyster salmon tuna trout goldfish piranha parrot toucan flamingo pelican ostrich peacock
      sparrow robin falcon eagle owl raven magpie swan goose duck chicken turkey pigeon hummingbird woodpecker canary gecko
      iguana chameleon lizard crocodile alligator dinosaur dragon unicorn phoenix griffin yeti frog toad salamander newt
      butterfly caterpillar ladybug firefly dragonfly beetle cricket snail spider bee ant sloth lemur gorilla kangaroo
      wombat platypus armadillo anteater meerkat mongoose porcupine chipmunk mole muffin pancake waffle cupcake pretzel
      noodle pickle taco burrito dumpling mango banana coconut pineapple avocado pumpkin potato carrot broccoli mushroom
      teapot balloon umbrella rocket robot comet planet volcano cactus trumpet banjo ukulele accordion trombone lantern
      kite bicycle submarine helicopter`),
    adjectives: list(`cute fluffy fuzzy happy jolly merry sunny breezy cozy dizzy bouncy bubbly cheeky cheerful clever
      curious daring dancing dazzling dreamy eager electric elegant epic famous fancy fearless flying friendly frosty funky
      funny gentle giant giggly glittery glowing golden goofy graceful grumpy hungry icy jazzy jumpy kind laughing lazy
      little lucky lunar magic majestic mellow mighty minty misty musical mysterious neon nimble noble orange peppy perky
      playful plucky polite proud purple puzzled quick quiet quirky radiant royal rusty salty sassy shiny shy silent silly
      silver singing sleepy sneaky snowy soggy solar sparkly speedy spicy spotted sticky stormy striped sweet swift tiny
      toasty turbo velvet wacky whistling wiggly wild wise witty wobbly yellow zany zesty zippy`),
  },
  es: {
    m: list(`oso gato perro conejo delfín pingüino tigre león leopardo jaguar lince lobo zorro coyote búfalo bisonte camello
      elefante hipopótamo rinoceronte canguro koala panda mapache tejón castor hurón hámster erizo topo armadillo ornitorrinco
      perezoso lémur gorila caballo poni unicornio dragón dinosaurio cocodrilo caimán camaleón lagarto sapo tritón pulpo
      calamar cangrejo camarón salmón atún tiburón pez narval loro tucán flamenco pelícano búho cuervo cisne pato ganso pavo
      gorrión canario colibrí halcón ñandú caracol escarabajo grillo mosquito abejorro ciempiés taco burrito churro tamal
      panqueque mango plátano coco aguacate tomate pepino brócoli hongo globo paraguas cohete robot cometa planeta volcán
      cactus tambor banjo ukelele trombón farol submarino helicóptero`),
    f: list(`oruga ardilla nutria tortuga jirafa cebra llama alpaca gacela pantera ballena foca morsa medusa langosta ostra
      trucha piraña rana salamandra iguana lagartija mariposa luciérnaga libélula mariquita abeja hormiga araña cigarra
      gallina paloma gaviota lechuza garza cigüeña urraca golondrina cacatúa cotorra mangosta marmota comadreja coneja oveja
      cabra vaca yegua gata tostada empanada quesadilla galleta magdalena rosquilla piña sandía papaya fresa calabaza
      zanahoria papa cebolla tetera linterna trompeta guitarra bicicleta estrella luna nube montaña sirena gárgola`),
    // masculine form: an ending in o becomes a, anything else never changes
    adjectives: list(`mojado mágico alegre feliz risueño curioso travieso valiente veloz dorado plateado morado amarillo rojo
      azul verde brillante luminoso eléctrico elegante famoso fantástico épico tímido dormido despierto
      gigante pequeño diminuto enorme peludo esponjoso suave dulce salado picante crujiente tibio helado nevado soleado
      lunar solar estelar cósmico galáctico misterioso secreto silencioso ruidoso musical rápido ágil astuto
      sabio noble real gracioso divertido loco chistoso inquieto tranquilo sereno amable tierno cariñoso simpático educado
      orgulloso intrépido audaz invencible legendario heroico glorioso majestuoso radiante chispeante colorido rayado moteado
      plumado aterciopelado perfumado hambriento goloso perezoso despistado distraído mareado confundido sorprendido
      asombrado afortunado aventurero viajero explosivo turbulento salvaje libre increíble especial único original genial
      fresco ligero elástico redondo cuadrado invisible`),
  },
};

/** The same key for every way of typing a name: no accents, capitals, spaces or dashes. */
export const nameKey = (text: string) => text.normalize('NFD').toLowerCase().replace(/[^a-z]/g, '');

const pick = <T>(items: T[]) => items[randomInt(items.length)];
const pair = (lang: Lang, noun: string, adjective: string): string[] =>
  lang === 'en' ? [adjective, noun]
    : [noun, WORDS.es.f.includes(noun) ? adjective.replace(/o$/, 'a') : adjective];

/** A free two-word name, or null when every one is in use. */
export function makeName(lang: Lang, taken: (key: string) => boolean): { slug: string; words: string[] } | null {
  const nouns = lang === 'en' ? WORDS.en.nouns : [...WORDS.es.m, ...WORDS.es.f];
  const { adjectives } = WORDS[lang];
  const result = (words: string[]) => ({ slug: words.map(nameKey).join('-'), words });
  for (let n = 0; n < 50; n++) {
    const words = pair(lang, pick(nouns), pick(adjectives));
    if (!taken(nameKey(words.join('')))) return result(words);
  }
  for (const noun of nouns) for (const adjective of adjectives) {
    const words = pair(lang, noun, adjective);
    if (!taken(nameKey(words.join('')))) return result(words);
  }
  return null;
}
