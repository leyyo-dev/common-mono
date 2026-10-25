type Rgb = [number, number, number];
type Hsl = [number, number, number];
interface Color {
    bg: string;
    fg?: string;
    name: string;
    kebab: string;
    tone: string;
    rgb: Rgb;
    hsl: Hsl;
    groups: Array<string>;
    aliases?: Array<string>;
    aliases2?: Array<string>;
    duplicated?: boolean;
}
export const items: Array<Color> = [
    {
    "bg": "#5D8AA8",
    "fg": "#FFFFFF",
    "name": "Air Force blue",
    "kebab": "air-force-blue",
    "tone": "",
    "rgb": [93, 138, 168],
    "hsl": [204, 30.1, 51.2],
    "groups": [],
    "aliases2": ["rackley"]
}, {
    "bg": "#F0F8FF",
    "fg": "#000000",
    "name": "Alice blue",
    "kebab": "alice-blue",
    "tone": "",
    "rgb": [240, 248, 255],
    "hsl": [208, 100, 97.1],
    "groups": [],
    "aliases": []
}, {
    "bg": "#EFDECD",
    "fg": "#000000",
    "name": "Almond",
    "kebab": "almond",
    "tone": "",
    "rgb": [239, 222, 205],
    "hsl": [30, 51.5, 87.1],
    "groups": [],
    "aliases": []
}, {
    "bg": "#E52B50",
    "fg": "#FFFFFF",
    "name": "Amaranth",
    "kebab": "amaranth",
    "tone": "light",
    "rgb": [229, 43, 80],
    "hsl": [348.1, 78.2, 53.3],
    "groups": ["yellow"],
    "aliases": ["amber"]
}, {
    "bg": "#FFBF00",
    "fg": "#000000",
    "name": "Amber",
    "kebab": "amber",
    "tone": "",
    "rgb": [255, 191, 0],
    "hsl": [44.9, 100, 50],
    "groups": [],
    "aliases": ["fluorescent-orange"]
}, {
    "bg": "#FF033E",
    "fg": "#FFFFFF",
    "name": "American rose",
    "kebab": "american-rose",
    "tone": "",
    "rgb": [255, 3, 62],
    "hsl": [346, 100, 50.6],
    "groups": [],
    "aliases": []
}, {
    "bg": "#9966CC",
    "fg": "#FFFFFF",
    "name": "Amethyst",
    "kebab": "amethyst",
    "tone": "",
    "rgb": [153, 102, 204],
    "hsl": [270, 50, 60],
    "groups": [],
    "aliases": []
}, {
    "bg": "#A4C639",
    "fg": "#000000",
    "name": "Android Green",
    "kebab": "android-green",
    "tone": "dark",
    "rgb": [164, 198, 57],
    "hsl": [74.5, 55.3, 50],
    "groups": ["green"],
    "aliases": ["green"]
}, {
    "bg": "#008000",
    "fg": "#FFFFFF",
    "name": "Ao",
    "kebab": "ao",
    "tone": "",
    "rgb": [0, 128, 0],
    "hsl": [120, 100, 25.1],
    "groups": [],
    "aliases": ["ghost-white"]
}, {
    "bg": "#8DB600",
    "fg": "#000000",
    "name": "Apple green",
    "kebab": "apple-green",
    "tone": "",
    "rgb": [141, 182, 0],
    "hsl": [73.5, 100, 35.7],
    "groups": [],
    "aliases": []
}, {
    "bg": "#FBCEB1",
    "fg": "#000000",
    "name": "Apricot",
    "kebab": "apricot",
    "tone": "",
    "rgb": [251, 206, 177],
    "hsl": [23.5, 90.2, 83.9],
    "groups": [],
    "aliases": []
}, {
    "bg": "#FAE7B5",
    "fg": "#000000",
    "name": "Banana Mania",
    "kebab": "banana-mania",
    "tone": "",
    "rgb": [250, 231, 181],
    "hsl": [43.5, 87.3, 84.5],
    "groups": [],
    "aliases": []
}, {
    "bg": "#FFE135",
    "fg": "#000000",
    "name": "Banana yellow",
    "kebab": "banana-yellow",
    "tone": "",
    "rgb": [255, 225, 53],
    "hsl": [51.1, 100, 60.4],
    "groups": [],
    "aliases": []
}, {
    "bg": "#848482",
    "fg": "#000000",
    "name": "Battleship grey",
    "kebab": "battleship-grey",
    "tone": "",
    "rgb": [132, 132, 130],
    "hsl": [60, 0.8, 51.4],
    "groups": [],
    "aliases": []
}, {
    "bg": "#98777B",
    "fg": "#FFFFFF",
    "name": "Bazaar",
    "kebab": "bazaar",
    "tone": "light",
    "rgb": [152, 119, 123],
    "hsl": [352.7, 13.8, 53.1],
    "groups": ["yellow"],
    "aliases": ["naples-yellow"]
}, {
    "bg": "#BCD4E6",
    "fg": "#000000",
    "name": "Beau blue",
    "kebab": "beau-blue",
    "tone": "light",
    "rgb": [188, 212, 230],
    "hsl": [205.7, 45.7, 82],
    "groups": ["orange"],
    "aliases": ["dogwood-rose", "navajo-white"]
}, {
    "bg": "#9F8170",
    "fg": "#000000",
    "name": "Beaver",
    "kebab": "beaver",
    "tone": "dark",
    "rgb": [159, 129, 112],
    "hsl": [21.7, 19.7, 53.1],
    "groups": ["blue"],
    "aliases": ["navy-blue", "navy"]
}, {
    "bg": "#F5F5DC",
    "fg": "#000000",
    "name": "Beige",
    "kebab": "beige",
    "tone": "",
    "rgb": [245, 245, 220],
    "hsl": [60, 55.6, 91.2],
    "groups": [],
    "aliases": []
}, {
    "bg": "#FFE4C4",
    "fg": "#000000",
    "name": "Bisque",
    "kebab": "bisque",
    "tone": "",
    "rgb": [255, 228, 196],
    "hsl": [32.5, 100, 88.4],
    "groups": [],
    "aliases": []
}, {
    "bg": "#3D2B1F",
    "fg": "#FFFFFF",
    "name": "Bistre",
    "kebab": "bistre",
    "tone": "",
    "rgb": [61, 43, 31],
    "hsl": [24, 32.6, 18],
    "groups": [],
    "aliases": []
}, {
    "bg": "#FE6F5E",
    "fg": "#000000",
    "name": "Bittersweet",
    "kebab": "bittersweet",
    "tone": "",
    "rgb": [254, 111, 94],
    "hsl": [6.4, 98.8, 68.2],
    "groups": [],
    "aliases": []
}, {
    "bg": "#000000",
    "fg": "#FFFFFF",
    "name": "Black",
    "kebab": "black",
    "tone": "",
    "rgb": [0, 0, 0],
    "hsl": [0, 0, 0],
    "groups": [],
    "aliases": []
}, {
    "bg": "#FFEBCD",
    "fg": "#000000",
    "name": "Blanched Almond",
    "kebab": "blanched-almond",
    "tone": "",
    "rgb": [255, 235, 205],
    "hsl": [36, 100, 90.2],
    "groups": [],
    "aliases": []
}, {
    "bg": "#318CE7",
    "fg": "#FFFFFF",
    "name": "Bleu de France",
    "kebab": "bleu-de-france",
    "tone": "dark",
    "rgb": [49, 140, 231],
    "hsl": [210, 79.1, 54.9],
    "groups": ["orange"],
    "aliases": ["ochre"]
}, {
    "bg": "#ACE5EE",
    "fg": "#000000",
    "name": "Blizzard Blue",
    "kebab": "blizzard-blue",
    "tone": "",
    "rgb": [172, 229, 238],
    "hsl": [188.2, 66, 80.4],
    "groups": [],
    "aliases": []
}, {
    "bg": "#FAF0BE",
    "fg": "#000000",
    "name": "Blond",
    "kebab": "blond",
    "tone": "",
    "rgb": [250, 240, 190],
    "hsl": [50, 85.7, 86.3],
    "groups": [],
    "aliases": []
}, {
    "bg": "#0000FF",
    "fg": "#FFFFFF",
    "name": "Blue",
    "kebab": "blue",
    "tone": "",
    "rgb": [0, 0, 255],
    "hsl": [240, 100, 50],
    "groups": [],
    "aliases": []
}, {
    "bg": "#A2A2D0",
    "fg": "#000000",
    "name": "Blue Bell",
    "kebab": "blue-bell",
    "tone": "",
    "rgb": [162, 162, 208],
    "hsl": [240, 32.9, 72.5],
    "groups": [],
    "aliases": []
}, {
    "bg": "#6699CC",
    "fg": "#000000",
    "name": "Blue Gray",
    "kebab": "blue-gray",
    "tone": "dark",
    "rgb": [102, 153, 204],
    "hsl": [210, 50, 60],
    "groups": ["purple"],
    "aliases": ["plum"]
}, {
    "bg": "#0D98BA",
    "fg": "#FFFFFF",
    "name": "Blue green",
    "kebab": "blue-green",
    "tone": "",
    "rgb": [13, 152, 186],
    "hsl": [191.8, 86.9, 39],
    "groups": [],
    "aliases": []
}, {
    "bg": "#8A2BE2",
    "fg": "#FFFFFF",
    "name": "Blue purple",
    "kebab": "blue-purple",
    "tone": "dark",
    "rgb": [138, 43, 226],
    "hsl": [271.1, 75.9, 52.7],
    "groups": ["green"],
    "aliases": ["blue-violet", "olive-green"]
}, {
    "bg": "#F2F3F4",
    "fg": "#000000",
    "name": "Munsell",
    "kebab": "munsell",
    "tone": "",
    "rgb": [242, 243, 244],
    "hsl": [210, 8.3, 95.3],
    "groups": [],
    "aliases": ["anti-flash-white", "mulberry", "mountbatten-pink", "mountain-meadow", "moss-green", "mordant-red-19", "moonstone-blue", "mode-beige", "moccasin", "misty-rose", "mint-green", "mint-cream", "mint", "mikado-yellow", "midnight-green", "midnight-blue", "melon", "medium-violet-red", "medium-turquoise", "medium-teal-blue", "medium-taupe", "medium-spring-green", "medium-spring-bud", "medium-slate-blue", "medium-sea-green", "medium-red-violet", "medium-purple", "medium-orchid", "medium-lavender-magenta", "medium-jungle-green", "medium-electric-blue", "medium-champagne", "medium-carmine", "medium-candy-apple-red", "medium-blue", "medium-aquamarine", "medium-persian-blue", "meat-brown", "maya-blue", "mauvelous", "mauve-taupe", "mauve", "maroon", "mantis", "mango-tango", "manatee", "malachite", "majorelle-blue", "maize", "mahogany", "magnolia", "magic-mint", "magenta", "macaroni-and-cheese", "msu-green", "lust", "liver", "lion", "linen", "lincoln-green", "lime-green", "lime", "lilac", "light-yellow", "light-taupe", "light-slate-gray", "light-sky-blue", "light-sea-green", "light-salmon-pink", "light-salmon", "light-pink", "light-pastel-purple", "light-khaki", "light-green", "light-gray", "light-goldenrod-yellow", "light-fuchsia-pink", "light-cyan", "light-cornflower-blue", "light-coral", "light-carmine-pink", "light-brown", "light-blue", "light-apricot", "light-thulian-pink", "light-crimson", "lemon-lime", "lemon-chiffon", "lemon-yellow", "lemon", "lawn-green", "lavender-rose", "lavender-purple", "lavender-pink", "lavender-mist", "lavender-magenta", "lavender-indigo", "lavender-gray", "lavender-blush", "lavender-blue", "lavender", "lava", "laurel-green", "laser-lemon", "lapis-lazuli", "languid-lavender", "la-salle-green", "khaki", "kelly-green", "ku-crimson", "jungle-green", "june-bud", "jonquil", "jazzberry-jam", "jasper", "jasmine", "jade", "ivory", "islamic-green", "isabelline", "iris", "international-orange", "international-klein-blue", "indigo", "indian-yellow", "indian-red", "india-green", "inchworm", "icterine", "hunter-green", "hot-pink", "hot-magenta", "hooker-green", "honeydew", "hollywood-cerise", "heliotrope", "heart-gold", "harvest-gold", "harvard-crimson", "harlequin", "hansa-yellow", "han-purple", "han-blue", "halay-be", "guppie-green", "grullo", "green-yellow", "green-blue", "green", "gray-asparagus", "gray", "granny-smith-apple", "goldenrod", "golden-yellow", "golden-poppy", "golden-brown", "gold", "glitter", "glaucous", "ginger", "ghost-white", "gamboge", "gainsboro", "fuzzy-wuzzy", "fulvous", "fuchsia-pink", "fuchsia", "french-rose", "french-lilac", "french-blue", "french-beige", "forest-green", "folly", "fluorescent-yellow", "fluorescent-pink", "fluorescent-orange", "cerise", "byzantium", "bright-turquoise", "brandeis-blue", "bone", "bole", "blush", "blue-violet", "bondi-blue", "boysenberry", "byzantine", "bright-pink"]
}, {
    "bg": "#FFDB58",
    "fg": "#000000",
    "name": "Mustard",
    "kebab": "mustard",
    "tone": "",
    "rgb": [255, 219, 88],
    "hsl": [47.1, 100, 67.3],
    "groups": [],
    "aliases": ["cerise-pink", "byzantium", "bright-turquoise", "brandeis-blue", "bone", "bole", "blush", "blue-violet", "bondi-blue", "boysenberry", "cerise", "byzantine", "bright-pink"]
}, {
    "bg": "#21421E",
    "fg": "#FFFFFF",
    "name": "Myrtle",
    "kebab": "myrtle",
    "tone": "",
    "rgb": [33, 66, 30],
    "hsl": [115, 37.5, 18.8],
    "groups": [],
    "aliases": ["cerise-pink", "byzantium", "bright-turquoise", "brandeis-blue", "bone", "bole", "blush", "blue-violet", "bondi-blue", "boysenberry"]
}, {
    "bg": "#F6ADC6",
    "fg": "#000000",
    "name": "Nadeshiko pink",
    "kebab": "nadeshiko-pink",
    "tone": "",
    "rgb": [246, 173, 198],
    "hsl": [339.5, 80.2, 82.2],
    "groups": [],
    "aliases": ["cerulean", "cg-blue", "bright-ube", "brandeis-blue", "bone", "bole", "blush", "blue-violet", "bondi-blue", "bright-turquoise", "boysenberry", "byzantium", "cerise-pink"]
}, {
    "bg": "#2A8000",
    "fg": "#FFFFFF",
    "name": "Napier green",
    "kebab": "napier-green",
    "tone": "",
    "rgb": [42, 128, 0],
    "hsl": [100.3, 100, 25.1],
    "groups": [],
    "aliases": ["cerulean", "cg-blue", "bright-ube", "brandeis-blue", "bone", "bole", "blush", "blue-violet", "bondi-blue", "bright-turquoise", "boysenberry", "byzantium"]
}, {
    "bg": "#FADA5E",
    "fg": "#000000",
    "name": "Naples yellow",
    "kebab": "naples-yellow",
    "tone": "",
    "rgb": [250, 218, 94],
    "hsl": [47.7, 94, 67.5],
    "groups": [],
    "aliases": ["cerulean-blue", "cg-blue", "bright-ube", "brandeis-blue", "bone", "bole", "blush", "blue-violet", "bondi-blue", "bright-turquoise", "boysenberry", "cerulean", "byzantium"]
}, {
    "bg": "#FFDEAD",
    "fg": "#000000",
    "name": "Navajo white",
    "kebab": "navajo-white",
    "tone": "",
    "rgb": [255, 222, 173],
    "hsl": [35.9, 100, 83.9],
    "groups": [],
    "aliases": ["cerulean-blue", "cg-blue", "bright-ube", "brandeis-blue", "bone", "bole", "blush", "blue-violet", "bondi-blue", "bright-turquoise", "boysenberry"]
}, {
    "bg": "#000080",
    "fg": "#FFFFFF",
    "name": "Navy blue",
    "kebab": "navy-blue",
    "tone": "",
    "rgb": [0, 0, 128],
    "hsl": [240, 100, 25.1],
    "groups": [],
    "aliases": ["chamoisee", "cg-red", "bright-ube", "brandeis-blue", "bone", "bole", "blush", "blue-violet", "bondi-blue", "cg-blue", "bright-turquoise", "boysenberry", "cerulean-blue"]
}, {
    "bg": "#FFA343",
    "fg": "#000000",
    "name": "Neon Carrot",
    "kebab": "neon-carrot",
    "tone": "",
    "rgb": [255, 163, 67],
    "hsl": [30.6, 100, 63.1],
    "groups": [],
    "aliases": ["chamoisee", "cg-red", "bright-ube", "brandeis-blue", "bone", "bole", "blush", "blue-violet", "bondi-blue", "cg-blue", "bright-turquoise", "boysenberry"]
}, {
    "bg": "#FE59C2",
    "fg": "#000000",
    "name": "Neon fuchsia",
    "kebab": "neon-fuchsia",
    "tone": "",
    "rgb": [254, 89, 194],
    "hsl": [321.8, 98.8, 67.3],
    "groups": [],
    "aliases": ["champagne", "cg-red", "bright-ube", "brandeis-blue", "bone", "bole", "blush", "blue-violet", "bondi-blue", "chamoisee", "cg-blue", "bright-turquoise", "boysenberry"]
}, {
    "bg": "#39FF14",
    "fg": "#000000",
    "name": "Neon green",
    "kebab": "neon-green",
    "tone": "",
    "rgb": [57, 255, 20],
    "hsl": [110.6, 100, 53.9],
    "groups": [],
    "aliases": ["champagne", "cg-red", "bright-ube", "brandeis-blue", "bone", "bole", "blush", "blue-violet", "bondi-blue"]
}, {
    "bg": "#A4DDED",
    "fg": "#000000",
    "name": "Non-photo blue",
    "kebab": "non-photo-blue",
    "tone": "",
    "rgb": [164, 221, 237],
    "hsl": [193.2, 67, 78.6],
    "groups": [],
    "aliases": ["charcoal", "cadet", "brilliant-lavender", "brass", "bone", "bole", "blush", "blue-violet", "brandeis-blue", "bondi-blue", "bright-ube", "cg-red", "champagne"]
}, {
    "bg": "#059033",
    "fg": "#FFFFFF",
    "name": "North Texas Green",
    "kebab": "north-texas-green",
    "tone": "",
    "rgb": [5, 144, 51],
    "hsl": [139.9, 93.3, 29.2],
    "groups": [],
    "aliases": ["charcoal", "cadet", "brilliant-lavender", "brass", "bone", "bole", "blush", "blue-violet", "brandeis-blue", "bondi-blue", "bright-ube", "cg-red"]
}, {
    "bg": "#0077BE",
    "fg": "#FFFFFF",
    "name": "Ocean Boat Blue",
    "kebab": "ocean-boat-blue",
    "tone": "",
    "rgb": [0, 119, 190],
    "hsl": [202.4, 100, 37.3],
    "groups": [],
    "aliases": ["chartreuse", "cadet", "brilliant-lavender", "brass", "bone", "bole", "blush", "blue-violet", "brandeis-blue", "bondi-blue", "bright-ube", "charcoal", "cg-red"]
}, {
    "bg": "#CC7722",
    "fg": "#000000",
    "name": "Ochre",
    "kebab": "ochre",
    "tone": "",
    "rgb": [204, 119, 34],
    "hsl": [30, 71.4, 46.7],
    "groups": [],
    "aliases": ["chartreuse", "cadet", "brilliant-lavender", "brass", "bone", "bole", "blush", "blue-violet", "brandeis-blue", "bondi-blue", "bright-ube"]
}, {
    "bg": "#008000",
    "fg": "#FFFFFF",
    "name": "Office green",
    "kebab": "office-green",
    "tone": "",
    "rgb": [0, 128, 0],
    "hsl": [120, 100, 25.1],
    "groups": [],
    "aliases": ["antique-white", "antique-fuchsia", "antique-brass", "anti-flash-white", "mulberry", "mountbatten-pink", "mountain-meadow", "moss-green", "mordant-red-19", "moonstone-blue", "mode-beige", "moccasin", "misty-rose", "mint-green", "mint-cream", "mint", "mikado-yellow", "midnight-green", "midnight-blue", "melon", "medium-violet-red", "medium-turquoise", "medium-teal-blue", "medium-taupe", "medium-spring-green", "medium-spring-bud", "medium-slate-blue", "medium-sea-green", "medium-red-violet", "medium-purple", "medium-orchid", "medium-lavender-magenta", "medium-jungle-green", "medium-electric-blue", "medium-champagne", "medium-carmine", "medium-candy-apple-red", "medium-blue", "medium-aquamarine", "medium-persian-blue", "meat-brown", "maya-blue", "mauvelous", "mauve-taupe", "mauve", "maroon", "mantis", "mango-tango", "manatee", "malachite", "majorelle-blue", "maize", "mahogany", "magnolia", "magic-mint", "magenta", "macaroni-and-cheese", "msu-green", "lust", "liver", "lion", "linen", "lincoln-green", "lime-green", "lime", "lilac", "light-yellow", "light-taupe", "light-slate-gray", "light-sky-blue", "light-sea-green", "light-salmon-pink", "light-salmon", "light-pink", "light-pastel-purple", "light-khaki", "light-green", "light-gray", "light-goldenrod-yellow", "light-fuchsia-pink", "light-cyan", "light-cornflower-blue", "light-coral", "light-carmine-pink", "light-brown", "light-blue", "light-apricot", "light-thulian-pink", "light-crimson", "lemon-lime", "lemon-chiffon", "lemon-yellow", "lemon", "lawn-green", "lavender-rose", "lavender-purple", "lavender-pink", "lavender-mist", "lavender-magenta", "lavender-indigo", "lavender-gray", "lavender-blush", "lavender-blue", "lavender", "lava", "laurel-green", "laser-lemon", "lapis-lazuli", "languid-lavender", "la-salle-green", "khaki", "kelly-green", "ku-crimson", "jungle-green", "june-bud", "jonquil", "jazzberry-jam", "jasper", "jasmine", "jade", "ivory", "islamic-green", "isabelline", "iris", "international-orange", "international-klein-blue", "indigo", "indian-yellow", "indian-red", "india-green", "inchworm", "icterine", "hunter-green", "hot-pink", "hot-magenta", "hooker-green", "honeydew", "hollywood-cerise", "heliotrope", "heart-gold", "harvest-gold", "harvard-crimson", "harlequin", "hansa-yellow", "han-purple", "han-blue", "halay-be", "guppie-green", "grullo", "green-yellow", "green-blue", "green", "gray-asparagus", "gray", "granny-smith-apple", "goldenrod", "golden-yellow", "golden-poppy", "golden-brown", "gold", "glitter", "glaucous", "ginger", "ghost-white", "gamboge", "gainsboro", "fuzzy-wuzzy", "fulvous", "fuchsia-pink", "fuchsia", "french-rose", "french-lilac", "french-blue", "french-beige", "forest-green", "folly", "fluorescent-yellow", "fluorescent-pink", "fluorescent-orange"]
}, {
    "bg": "#CFB53B",
    "fg": "#000000",
    "name": "Old gold",
    "kebab": "old-gold",
    "tone": "",
    "rgb": [207, 181, 59],
    "hsl": [49.5, 60.7, 52.2],
    "groups": [],
    "aliases": ["charcoal", "cadet", "brilliant-lavender", "brass", "bone", "bole", "blush", "blue-violet", "brandeis-blue", "bondi-blue", "bright-ube", "cg-red"]
}, {
    "bg": "#FDF5E6",
    "fg": "#000000",
    "name": "Old lace",
    "kebab": "old-lace",
    "tone": "",
    "rgb": [253, 245, 230],
    "hsl": [39.1, 85.2, 94.7],
    "groups": [],
    "aliases": ["chartreuse", "cadet", "brilliant-lavender", "brass", "bone", "bole", "blush", "blue-violet", "brandeis-blue", "bondi-blue", "bright-ube"]
}, {
    "bg": "#796878",
    "fg": "#FFFFFF",
    "name": "Old lavender",
    "kebab": "old-lavender",
    "tone": "",
    "rgb": [121, 104, 120],
    "hsl": [303.5, 7.6, 44.1],
    "groups": [],
    "aliases": ["cherry", "burnt-orange", "bright-maroon", "boysenberry", "bondi-blue", "blush", "blue-violet", "bottle-green", "bole", "chartreuse", "cadet", "brilliant-lavender", "brass", "bone", "brandeis-blue", "bright-ube"]
}, {
    "bg": "#673147",
    "fg": "#FFFFFF",
    "name": "Old mauve",
    "kebab": "old-mauve",
    "tone": "",
    "rgb": [103, 49, 71],
    "hsl": [335.6, 35.5, 29.8],
    "groups": [],
    "aliases": ["cherry", "burnt-orange", "bright-maroon", "boysenberry", "bondi-blue", "blush", "blue-violet", "bottle-green", "bole"]
}, {
    "bg": "#C08081",
    "fg": "#000000",
    "name": "Old rose",
    "kebab": "old-rose",
    "tone": "",
    "rgb": [192, 128, 129],
    "hsl": [359.1, 33.7, 62.7],
    "groups": [],
    "aliases": ["cherry-blossom-pink", "cadet-grey", "brilliant-rose", "brass", "bone", "bole", "blush", "blue-violet", "brilliant-lavender", "brandeis-blue", "bondi-blue", "cadet-blue", "cadet", "bright-ube", "cherry", "burnt-orange", "bright-maroon", "boysenberry", "bottle-green"]
}, {
    "bg": "#808000",
    "fg": "#FFFFFF",
    "name": "Olive",
    "kebab": "olive",
    "tone": "",
    "rgb": [128, 128, 0],
    "hsl": [60, 100, 25.1],
    "groups": [],
    "aliases": ["cherry-blossom-pink", "cadet-grey", "brilliant-rose", "brass", "bone", "bole", "blush", "blue-violet", "brilliant-lavender", "brandeis-blue", "bondi-blue", "cadet-blue", "cadet", "bright-ube"]
}, {
    "bg": "#6B8E23",
    "fg": "#FFFFFF",
    "name": "Olive Drab",
    "kebab": "olive-drab",
    "tone": "",
    "rgb": [107, 142, 35],
    "hsl": [79.6, 60.5, 34.7],
    "groups": [],
    "aliases": ["chestnut", "cadet-blue", "brilliant-lavender", "brass", "bone", "bole", "blush", "blue-violet", "brandeis-blue", "bondi-blue", "cherry-blossom-pink", "cadet-grey", "brilliant-rose", "cadet", "bright-ube"]
}, {
    "bg": "#BAB86C",
    "fg": "#000000",
    "name": "Olive Green",
    "kebab": "olive-green",
    "tone": "",
    "rgb": [186, 184, 108],
    "hsl": [58.5, 36.1, 57.6],
    "groups": [],
    "aliases": ["chestnut", "cadet-blue", "brilliant-lavender", "brass", "bone", "bole", "blush", "blue-violet", "brandeis-blue", "bondi-blue"]
}, {
    "bg": "#9AB973",
    "fg": "#000000",
    "name": "Olivine",
    "kebab": "olivine",
    "tone": "",
    "rgb": [154, 185, 115],
    "hsl": [86.6, 33.3, 58.8],
    "groups": [],
    "aliases": ["chocolate", "cadet-grey", "brilliant-rose", "brass", "bone", "bole", "blush", "blue-violet", "brilliant-lavender", "brandeis-blue", "bondi-blue", "chestnut", "cadet-blue"]
}, {
    "bg": "#0F0F0F",
    "fg": "#FFFFFF",
    "name": "Onyx",
    "kebab": "onyx",
    "tone": "",
    "rgb": [15, 15, 15],
    "hsl": [0, 0, 5.9],
    "groups": [],
    "aliases": ["chocolate", "cadet-grey", "brilliant-rose", "brass", "bone", "bole", "blush", "blue-violet", "brilliant-lavender", "brandeis-blue", "bondi-blue"]
}, {
    "bg": "#B784A7",
    "fg": "#000000",
    "name": "Opera mauve",
    "kebab": "opera-mauve",
    "tone": "",
    "rgb": [183, 132, 167],
    "hsl": [318.8, 26.2, 61.8],
    "groups": [],
    "aliases": ["chrome-yellow", "cadmium-green", "brilliant-rose", "brass", "bone", "bole", "blush", "blue-violet", "cadet-grey", "brilliant-lavender", "brandeis-blue", "bondi-blue", "chocolate"]
}, {
    "bg": "#FFA500",
    "fg": "#000000",
    "name": "Orange",
    "kebab": "orange",
    "tone": "",
    "rgb": [255, 165, 0],
    "hsl": [38.8, 100, 50],
    "groups": [],
    "aliases": ["chrome-yellow", "cadmium-green", "brilliant-rose", "brass", "bone", "bole", "blush", "blue-violet", "cadet-grey", "brilliant-lavender", "brandeis-blue", "bondi-blue"]
}, {
    "bg": "#F8D568",
    "fg": "#000000",
    "name": "Orange Yellow",
    "kebab": "orange-yellow",
    "tone": "",
    "rgb": [248, 213, 104],
    "hsl": [45.4, 91.1, 69],
    "groups": [],
    "aliases": ["cinereous", "cadmium-green", "brilliant-rose", "brass", "bone", "bole", "blush", "blue-violet", "chrome-yellow", "cadet-grey", "brilliant-lavender", "brandeis-blue", "bondi-blue"]
}, {
    "bg": "#FF9F00",
    "fg": "#000000",
    "name": "Orange peel",
    "kebab": "orange-peel",
    "tone": "",
    "rgb": [255, 159, 0],
    "hsl": [37.4, 100, 50],
    "groups": [],
    "aliases": ["cinereous", "cadmium-green", "brilliant-rose", "brass", "bone", "bole", "blush", "blue-violet"]
}, {
    "bg": "#FF4500",
    "fg": "#FFFFFF",
    "name": "Orange red",
    "kebab": "orange-red",
    "tone": "",
    "rgb": [255, 69, 0],
    "hsl": [16.2, 100, 50],
    "groups": [],
    "aliases": ["cinnabar", "cadmium-orange", "brink-pink", "brick-red", "boston-university-red", "bole", "blush", "blue-violet", "bone", "brass", "brilliant-rose", "cadmium-green", "cinereous"]
}, {
    "bg": "#DA70D6",
    "fg": "#000000",
    "name": "Orchid",
    "kebab": "orchid",
    "tone": "",
    "rgb": [218, 112, 214],
    "hsl": [302.3, 58.9, 64.7],
    "groups": [],
    "aliases": ["cinnabar", "cadmium-orange", "brink-pink", "brick-red", "boston-university-red", "bole", "blush", "blue-violet", "bone", "brass", "brilliant-rose", "cadmium-green"]
}, {
    "bg": "#654321",
    "fg": "#FFFFFF",
    "name": "Otter brown",
    "kebab": "otter-brown",
    "tone": "",
    "rgb": [101, 67, 33],
    "hsl": [30, 50.7, 26.3],
    "groups": [],
    "aliases": ["cinnamon", "cadet", "brilliant-lavender", "brass", "bone", "bole", "blush", "blue-violet", "brandeis-blue", "bondi-blue", "bright-ube", "cinnabar", "cadmium-orange", "brink-pink", "brick-red", "boston-university-red", "brilliant-rose", "cadmium-green"]
}, {
    "bg": "#414A4C",
    "fg": "#FFFFFF",
    "name": "Outer Space",
    "kebab": "outer-space",
    "tone": "",
    "rgb": [65, 74, 76],
    "hsl": [190.9, 7.8, 27.6],
    "groups": [],
    "aliases": ["cinnamon", "cadet", "brilliant-lavender", "brass", "bone", "bole", "blush", "blue-violet", "brandeis-blue", "bondi-blue", "bright-ube"]
}, {
    "bg": "#FF6E4A",
    "fg": "#000000",
    "name": "Outrageous Orange",
    "kebab": "outrageous-orange",
    "tone": "",
    "rgb": [255, 110, 74],
    "hsl": [11.9, 100, 64.5],
    "groups": [],
    "aliases": ["citrine", "cadmium-red", "brink-pink", "brick-red", "boston-university-red", "bole", "blush", "blue-violet", "bone", "brass", "cadmium-orange", "brilliant-rose", "cinnamon", "cadet", "brilliant-lavender", "brandeis-blue", "bondi-blue", "bright-ube"]
}, {
    "bg": "#002147",
    "fg": "#FFFFFF",
    "name": "Oxford Blue",
    "kebab": "oxford-blue",
    "tone": "",
    "rgb": [0, 33, 71],
    "hsl": [212.1, 100, 13.9],
    "groups": [],
    "aliases": ["citrine", "cadmium-red", "brink-pink", "brick-red", "boston-university-red", "bole", "blush", "blue-violet", "bone", "brass", "cadmium-orange", "brilliant-rose"]
}, {
    "bg": "#1CA9C9",
    "fg": "#000000",
    "name": "Pacific Blue",
    "kebab": "pacific-blue",
    "tone": "",
    "rgb": [28, 169, 201],
    "hsl": [191.1, 75.5, 44.9],
    "groups": [],
    "aliases": ["classic-rose", "cadmium-red", "brink-pink", "brick-red", "boston-university-red", "bole", "blush", "blue-violet", "bone", "brass", "citrine", "cadmium-orange", "brilliant-rose"]
}, {
    "bg": "#006600",
    "fg": "#FFFFFF",
    "name": "Pakistan green",
    "kebab": "pakistan-green",
    "tone": "",
    "rgb": [0, 102, 0],
    "hsl": [120, 100, 20],
    "groups": [],
    "aliases": ["classic-rose", "cadmium-red", "brink-pink", "brick-red", "boston-university-red", "bole", "blush", "blue-violet", "bone", "brass"]
}, {
    "bg": "#273BE2",
    "fg": "#FFFFFF",
    "name": "Palatinate blue",
    "kebab": "palatinate-blue",
    "tone": "",
    "rgb": [39, 59, 226],
    "hsl": [233.6, 76.3, 52],
    "groups": [],
    "aliases": ["cobalt", "cadmium-yellow", "british-racing-green", "brick-red", "boston-university-red", "bole", "blush", "blue-violet", "bone", "brink-pink", "brass", "cadmium-red", "classic-rose"]
}, {
    "bg": "#682860",
    "fg": "#FFFFFF",
    "name": "Palatinate purple",
    "kebab": "palatinate-purple",
    "tone": "",
    "rgb": [104, 40, 96],
    "hsl": [307.5, 44.4, 28.2],
    "groups": [],
    "aliases": ["cobalt", "cadmium-yellow", "british-racing-green", "brick-red", "boston-university-red", "bole", "blush", "blue-violet", "bone", "brink-pink", "brass", "cadmium-red"]
}, {
    "bg": "#BCD4E6",
    "fg": "#000000",
    "name": "Pale aqua",
    "kebab": "pale-aqua",
    "tone": "",
    "rgb": [188, 212, 230],
    "hsl": [205.7, 45.7, 82],
    "groups": [],
    "aliases": ["ball-blue", "baby-pink", "lime-green", "baby-blue-eyes", "baby-blue", "azure-mist-web", "azure", "awesome", "auro-metal-saurus", "aureolin", "auburn", "brown", "atomic-tangerine", "asparagus", "ash-grey", "arylide-yellow", "army-green", "aquamarine", "aqua", "cyan", "electric-crimson", "electric-blue", "egyptian-blue", "eggshell", "eggplant", "ecru", "earth-yellow", "duke-blue", "drab", "dollar-bill", "dogwood-rose", "dodger-blue", "dim-gray", "desert-sand", "desert", "denim", "deep-sky-blue", "deep-saffron", "deep-pink", "deep-peach", "deep-magenta", "deep-lilac", "deep-jungle-green", "deep-fuchsia", "deep-coffee", "deep-chestnut", "deep-champagne", "deep-cerise", "deep-carrot-orange", "deep-carmine-pink", "deep-carmine", "debian-red", "davy-grey", "dartmouth-green", "dark-violet", "dark-turquoise", "dark-terra-cotta", "dark-taupe", "dark-tangerine", "dark-tan", "dark-spring-green", "dark-slate-gray", "dark-slate-blue", "dark-sienna", "dark-sea-green", "dark-scarlet", "dark-salmon", "dark-red", "dark-raspberry", "dark-powder-blue", "dark-pink", "dark-pastel-red", "dark-pastel-purple", "dark-pastel-green", "dark-pastel-blue", "dark-orchid", "dark-orange", "dark-olive-green", "dark-midnight-blue", "dark-magenta", "dark-lavender", "dark-lava", "dark-khaki", "dark-jungle-green", "dark-green", "dark-gray", "dark-goldenrod", "dark-electric-blue", "dark-cyan", "dark-coral", "dark-chestnut", "dark-cerulean", "dark-candy-apple-red", "dark-byzantium", "dark-brown", "dark-blue", "dandelion", "daffodil"]
}, {
    "bg": "#AFEEEE",
    "fg": "#000000",
    "name": "Pale blue",
    "kebab": "pale-blue",
    "tone": "",
    "rgb": [175, 238, 238],
    "hsl": [180, 64.9, 81],
    "groups": [],
    "aliases": ["chamoisee", "cg-red", "bright-ube", "brandeis-blue", "bone", "bole", "blush", "blue-violet", "bondi-blue", "cg-blue", "bright-turquoise", "boysenberry"]
}, {
    "bg": "#987654",
    "fg": "#FFFFFF",
    "name": "Pale brown",
    "kebab": "pale-brown",
    "tone": "",
    "rgb": [152, 118, 84],
    "hsl": [30, 28.8, 46.3],
    "groups": [],
    "aliases": ["champagne", "cg-red", "bright-ube", "brandeis-blue", "bone", "bole", "blush", "blue-violet", "bondi-blue"]
}, {
    "bg": "#AF4035",
    "fg": "#FFFFFF",
    "name": "Pale carmine",
    "kebab": "pale-carmine",
    "tone": "",
    "rgb": [175, 64, 53],
    "hsl": [5.4, 53.5, 44.7],
    "groups": [],
    "aliases": ["charcoal", "cadet", "brilliant-lavender", "brass", "bone", "bole", "blush", "blue-violet", "brandeis-blue", "bondi-blue", "bright-ube", "cg-red"]
}, {
    "bg": "#9BC4E2",
    "fg": "#000000",
    "name": "Pale cerulean",
    "kebab": "pale-cerulean",
    "tone": "",
    "rgb": [155, 196, 226],
    "hsl": [205.4, 55, 74.7],
    "groups": [],
    "aliases": ["chartreuse", "cadet", "brilliant-lavender", "brass", "bone", "bole", "blush", "blue-violet", "brandeis-blue", "bondi-blue", "bright-ube"]
}, {
    "bg": "#DDADAF",
    "fg": "#000000",
    "name": "Pale chestnut",
    "kebab": "pale-chestnut",
    "tone": "",
    "rgb": [221, 173, 175],
    "hsl": [357.5, 41.4, 77.3],
    "groups": [],
    "aliases": ["cherry", "burnt-orange", "bright-maroon", "boysenberry", "bondi-blue", "blush", "blue-violet", "bottle-green", "bole"]
}, {
    "bg": "#DA8A67",
    "fg": "#000000",
    "name": "Pale copper",
    "kebab": "pale-copper",
    "tone": "",
    "rgb": [218, 138, 103],
    "hsl": [18.3, 60.8, 62.9],
    "groups": [],
    "aliases": ["cherry-blossom-pink", "cadet-grey", "brilliant-rose", "brass", "bone", "bole", "blush", "blue-violet", "brilliant-lavender", "brandeis-blue", "bondi-blue", "cadet-blue", "cadet", "bright-ube"]
}, {
    "bg": "#ABCDEF",
    "fg": "#000000",
    "name": "Pale cornflower blue",
    "kebab": "pale-cornflower-blue",
    "tone": "",
    "rgb": [171, 205, 239],
    "hsl": [210, 68, 80.4],
    "groups": [],
    "aliases": ["chestnut", "cadet-blue", "brilliant-lavender", "brass", "bone", "bole", "blush", "blue-violet", "brandeis-blue", "bondi-blue"]
}, {
    "bg": "#E6BE8A",
    "fg": "#000000",
    "name": "Pale gold",
    "kebab": "pale-gold",
    "tone": "",
    "rgb": [230, 190, 138],
    "hsl": [33.9, 64.8, 72.2],
    "groups": [],
    "aliases": ["chocolate", "cadet-grey", "brilliant-rose", "brass", "bone", "bole", "blush", "blue-violet", "brilliant-lavender", "brandeis-blue", "bondi-blue"]
}, {
    "bg": "#EEE8AA",
    "fg": "#000000",
    "name": "Pale goldenrod",
    "kebab": "pale-goldenrod",
    "tone": "",
    "rgb": [238, 232, 170],
    "hsl": [54.7, 66.7, 80],
    "groups": [],
    "aliases": ["chrome-yellow", "cadmium-green", "brilliant-rose", "brass", "bone", "bole", "blush", "blue-violet", "cadet-grey", "brilliant-lavender", "brandeis-blue", "bondi-blue"]
}, {
    "bg": "#98FB98",
    "fg": "#000000",
    "name": "Pale green",
    "kebab": "pale-green",
    "tone": "",
    "rgb": [152, 251, 152],
    "hsl": [120, 92.5, 79],
    "groups": [],
    "aliases": ["cinereous", "cadmium-green", "brilliant-rose", "brass", "bone", "bole", "blush", "blue-violet"]
}, {
    "bg": "#DCD0FF",
    "fg": "#000000",
    "name": "Pale lavender",
    "kebab": "pale-lavender",
    "tone": "",
    "rgb": [220, 208, 255],
    "hsl": [255.3, 100, 90.8],
    "groups": [],
    "aliases": ["cinnabar", "cadmium-orange", "brink-pink", "brick-red", "boston-university-red", "bole", "blush", "blue-violet", "bone", "brass", "brilliant-rose", "cadmium-green"]
}, {
    "bg": "#F984E5",
    "fg": "#000000",
    "name": "Pale magenta",
    "kebab": "pale-magenta",
    "tone": "",
    "rgb": [249, 132, 229],
    "hsl": [310.3, 90.7, 74.7],
    "groups": [],
    "aliases": ["cinnamon", "cadet", "brilliant-lavender", "brass", "bone", "bole", "blush", "blue-violet", "brandeis-blue", "bondi-blue", "bright-ube"]
}, {
    "bg": "#FADADD",
    "fg": "#000000",
    "name": "Pale pink",
    "kebab": "pale-pink",
    "tone": "",
    "rgb": [250, 218, 221],
    "hsl": [354.4, 76.2, 91.8],
    "groups": [],
    "aliases": ["citrine", "cadmium-red", "brink-pink", "brick-red", "boston-university-red", "bole", "blush", "blue-violet", "bone", "brass", "cadmium-orange", "brilliant-rose"]
}, {
    "bg": "#DDA0DD",
    "fg": "#000000",
    "name": "Pale plum",
    "kebab": "pale-plum",
    "tone": "",
    "rgb": [221, 160, 221],
    "hsl": [300, 47.3, 74.7],
    "groups": [],
    "aliases": ["classic-rose", "cadmium-red", "brink-pink", "brick-red", "boston-university-red", "bole", "blush", "blue-violet", "bone", "brass"]
}, {
    "bg": "#DB7093",
    "fg": "#000000",
    "name": "Pale red violet",
    "kebab": "pale-red-violet",
    "tone": "",
    "rgb": [219, 112, 147],
    "hsl": [340.4, 59.8, 64.9],
    "groups": [],
    "aliases": ["cobalt", "cadmium-yellow", "british-racing-green", "brick-red", "boston-university-red", "bole", "blush", "blue-violet", "bone", "brink-pink", "brass", "cadmium-red"]
}, {
    "bg": "#96DED1",
    "fg": "#000000",
    "name": "Pale robin egg blue",
    "kebab": "pale-robin-egg-blue",
    "tone": "",
    "rgb": [150, 222, 209],
    "hsl": [169.2, 52.2, 72.9],
    "groups": [],
    "aliases": ["cocoa-brown", "cg-blue", "bright-ube", "brandeis-blue", "bone", "bole", "blush", "blue-violet", "bondi-blue", "bright-turquoise", "boysenberry", "cobalt", "cadmium-yellow", "british-racing-green", "brick-red", "boston-university-red", "brink-pink", "brass", "cadmium-red"]
}, {
    "bg": "#C9C0BB",
    "fg": "#000000",
    "name": "Pale silver",
    "kebab": "pale-silver",
    "tone": "",
    "rgb": [201, 192, 187],
    "hsl": [21.4, 11.5, 76.1],
    "groups": [],
    "aliases": ["cocoa-brown", "cg-blue", "bright-ube", "brandeis-blue", "bone", "bole", "blush", "blue-violet", "bondi-blue", "bright-turquoise", "boysenberry"]
}, {
    "bg": "#ECEBBD",
    "fg": "#000000",
    "name": "Pale spring bud",
    "kebab": "pale-spring-bud",
    "tone": "",
    "rgb": [236, 235, 189],
    "hsl": [58.7, 55.3, 83.3],
    "groups": [],
    "aliases": ["coffee", "caf-au-lait", "british-racing-green", "brick-red", "boston-university-red", "bole", "blush", "blue-violet", "bone", "cadmium-yellow", "brink-pink", "brass", "cocoa-brown", "cg-blue", "bright-ube", "brandeis-blue", "bondi-blue", "bright-turquoise", "boysenberry"]
}, {
    "bg": "#BC987E",
    "fg": "#000000",
    "name": "Pale taupe",
    "kebab": "pale-taupe",
    "tone": "",
    "rgb": [188, 152, 126],
    "hsl": [25.2, 31.6, 61.6],
    "groups": [],
    "aliases": ["coffee", "caf-au-lait", "british-racing-green", "brick-red", "boston-university-red", "bole", "blush", "blue-violet", "bone", "cadmium-yellow", "brink-pink", "brass"]
}, {
    "bg": "#DB7093",
    "fg": "#000000",
    "name": "Pale violet red",
    "kebab": "pale-violet-red",
    "tone": "",
    "rgb": [219, 112, 147],
    "hsl": [340.4, 59.8, 64.9],
    "groups": [],
    "aliases": ["citrine", "cadmium-red", "brink-pink", "brick-red", "boston-university-red", "bole", "blush", "blue-violet", "bone", "brass", "cadmium-orange", "brilliant-rose"]
}, {
    "bg": "#78184A",
    "fg": "#FFFFFF",
    "name": "Pansy purple",
    "kebab": "pansy-purple",
    "tone": "",
    "rgb": [120, 24, 74],
    "hsl": [328.8, 66.7, 28.2],
    "groups": [],
    "aliases": ["cool-black", "caf-noir", "bronze", "bright-cerulean", "boston-university-red", "bole", "blush", "blue-violet", "brick-red", "bone", "british-racing-green", "caf-au-lait", "columbia-blue", "coffee", "cadmium-yellow", "brink-pink", "brass"]
}, {
    "bg": "#FFEFD5",
    "fg": "#000000",
    "name": "Papaya whip",
    "kebab": "papaya-whip",
    "tone": "",
    "rgb": [255, 239, 213],
    "hsl": [37.1, 100, 91.8],
    "groups": [],
    "aliases": ["columbia-blue", "caf-au-lait", "british-racing-green", "brick-red", "boston-university-red", "bole", "blush", "blue-violet", "bone"]
}, {
    "bg": "#50C878",
    "fg": "#000000",
    "name": "Paris Green",
    "kebab": "paris-green",
    "tone": "",
    "rgb": [80, 200, 120],
    "hsl": [140, 52.2, 54.9],
    "groups": [],
    "aliases": ["boysenberry", "bondi-blue", "blush", "blue-violet"]
}, {
    "bg": "#AEC6CF",
    "fg": "#000000",
    "name": "Pastel blue",
    "kebab": "pastel-blue",
    "tone": "",
    "rgb": [174, 198, 207],
    "hsl": [196.4, 25.6, 74.7],
    "groups": [],
    "aliases": ["cool-grey", "caf-noir", "bronze", "bright-cerulean", "boston-university-red", "bole", "blush", "blue-violet", "brick-red", "bone", "british-racing-green", "cool-black", "caf-au-lait"]
}, {
    "bg": "#836953",
    "fg": "#FFFFFF",
    "name": "Pastel brown",
    "kebab": "pastel-brown",
    "tone": "",
    "rgb": [131, 105, 83],
    "hsl": [27.5, 22.4, 42],
    "groups": [],
    "aliases": ["cool-grey", "caf-noir", "bronze", "bright-cerulean", "boston-university-red", "bole", "blush", "blue-violet", "brick-red", "bone", "british-racing-green"]
}, {
    "bg": "#CFCFC4",
    "fg": "#000000",
    "name": "Pastel gray",
    "kebab": "pastel-gray",
    "tone": "",
    "rgb": [207, 207, 196],
    "hsl": [60, 10.3, 79],
    "groups": [],
    "aliases": ["copper", "cal-poly-pomona-green", "bronze", "bright-cerulean", "boston-university-red", "bole", "blush", "blue-violet", "brick-red", "bone", "caf-noir", "british-racing-green", "cool-grey"]
}, {
    "bg": "#77DD77",
    "fg": "#000000",
    "name": "Pastel green",
    "kebab": "pastel-green",
    "tone": "",
    "rgb": [119, 221, 119],
    "hsl": [120, 60, 66.7],
    "groups": [],
    "aliases": ["copper", "cal-poly-pomona-green", "bronze", "bright-cerulean", "boston-university-red", "bole", "blush", "blue-violet", "brick-red", "bone", "caf-noir", "british-racing-green"]
}, {
    "bg": "#F49AC2",
    "fg": "#000000",
    "name": "Pastel magenta",
    "kebab": "pastel-magenta",
    "tone": "",
    "rgb": [244, 154, 194],
    "hsl": [333.3, 80.4, 78],
    "groups": [],
    "aliases": ["copper-rose", "cal-poly-pomona-green", "bronze", "bright-cerulean", "boston-university-red", "bole", "blush", "blue-violet", "brick-red", "bone", "copper", "caf-noir", "british-racing-green"]
}, {
    "bg": "#FFB347",
    "fg": "#000000",
    "name": "Pastel orange",
    "kebab": "pastel-orange",
    "tone": "",
    "rgb": [255, 179, 71],
    "hsl": [35.2, 100, 63.9],
    "groups": [],
    "aliases": ["copper-rose", "cal-poly-pomona-green", "bronze", "bright-cerulean", "boston-university-red", "bole", "blush", "blue-violet", "brick-red", "bone"]
}, {
    "bg": "#FFD1DC",
    "fg": "#000000",
    "name": "Pastel pink",
    "kebab": "pastel-pink",
    "tone": "",
    "rgb": [255, 209, 220],
    "hsl": [345.7, 100, 91],
    "groups": [],
    "aliases": ["coquelicot", "cambridge-blue", "brown", "cal-poly-pomona-green", "bronze", "bright-cerulean", "boston-university-red", "bole", "blush", "blue-violet", "brick-red", "bone", "copper-rose"]
}, {
    "bg": "#B39EB5",
    "fg": "#000000",
    "name": "Pastel purple",
    "kebab": "pastel-purple",
    "tone": "",
    "rgb": [179, 158, 181],
    "hsl": [294.8, 13.5, 66.5],
    "groups": [],
    "aliases": ["coquelicot", "cambridge-blue", "brown", "cal-poly-pomona-green", "bronze", "bright-cerulean", "boston-university-red", "bole", "blush", "blue-violet", "brick-red", "bone"]
}, {
    "bg": "#FF6961",
    "fg": "#000000",
    "name": "Pastel red",
    "kebab": "pastel-red",
    "tone": "",
    "rgb": [255, 105, 97],
    "hsl": [3, 100, 69],
    "groups": [],
    "aliases": ["coral", "cambridge-blue", "brown", "coquelicot", "cal-poly-pomona-green", "bronze", "bright-cerulean", "boston-university-red", "bole", "blush", "blue-violet", "brick-red", "bone"]
}, {
    "bg": "#CB99C9",
    "fg": "#000000",
    "name": "Pastel violet",
    "kebab": "pastel-violet",
    "tone": "",
    "rgb": [203, 153, 201],
    "hsl": [302.4, 32.5, 69.8],
    "groups": [],
    "aliases": ["coral", "cambridge-blue", "brown"]
}, {
    "bg": "#FDFD96",
    "fg": "#000000",
    "name": "Pastel yellow",
    "kebab": "pastel-yellow",
    "tone": "",
    "rgb": [253, 253, 150],
    "hsl": [60, 96.3, 79],
    "groups": [],
    "aliases": ["coral-pink", "camel", "bubble-gum", "bright-cerulean", "boston-university-red", "bole", "blush", "blue-violet", "brown", "cambridge-blue", "coral"]
}, {
    "bg": "#800080",
    "fg": "#FFFFFF",
    "name": "Patriarch",
    "kebab": "patriarch",
    "tone": "",
    "rgb": [128, 0, 128],
    "hsl": [300, 100, 25.1],
    "groups": [],
    "aliases": ["coral-pink", "camel", "bubble-gum", "bright-cerulean", "boston-university-red", "bole", "blush", "blue-violet", "brown", "cambridge-blue"]
}, {
    "bg": "#536878",
    "fg": "#FFFFFF",
    "name": "Payne grey",
    "kebab": "payne-grey",
    "tone": "",
    "rgb": [83, 104, 120],
    "hsl": [205.9, 18.2, 39.8],
    "groups": [],
    "aliases": ["coral-red", "camel", "bubble-gum", "bright-cerulean", "boston-university-red", "bole", "blush", "blue-violet", "brown", "coral-pink", "cambridge-blue"]
}, {
    "bg": "#FFE5B4",
    "fg": "#000000",
    "name": "Peach",
    "kebab": "peach",
    "tone": "",
    "rgb": [255, 229, 180],
    "hsl": [39.2, 100, 85.3],
    "groups": [],
    "aliases": ["coral-red", "camel", "bubble-gum", "bright-cerulean", "boston-university-red", "bole", "blush", "blue-violet", "brown"]
}, {
    "bg": "#FFDAB9",
    "fg": "#000000",
    "name": "Peach puff",
    "kebab": "peach-puff",
    "tone": "",
    "rgb": [255, 218, 185],
    "hsl": [28.3, 100, 86.3],
    "groups": [],
    "aliases": ["cordovan", "camouflage-green", "bubble-gum", "bright-cerulean", "boston-university-red", "bole", "blush", "blue-violet", "camel", "brown", "coral-red"]
}, {
    "bg": "#FADFAD",
    "fg": "#000000",
    "name": "Peach yellow",
    "kebab": "peach-yellow",
    "tone": "",
    "rgb": [250, 223, 173],
    "hsl": [39, 88.5, 82.9],
    "groups": [],
    "aliases": ["cordovan", "camouflage-green", "bubble-gum", "bright-cerulean", "boston-university-red", "bole", "blush", "blue-violet", "camel", "brown"]
}, {
    "bg": "#D1E231",
    "fg": "#000000",
    "name": "Pear",
    "kebab": "pear",
    "tone": "",
    "rgb": [209, 226, 49],
    "hsl": [65.8, 75.3, 53.9],
    "groups": [],
    "aliases": ["corn", "camouflage-green", "bubble-gum", "bright-cerulean", "boston-university-red", "bole", "blush", "blue-violet", "cordovan", "camel", "brown"]
}, {
    "bg": "#EAE0C8",
    "fg": "#000000",
    "name": "Pearl",
    "kebab": "pearl",
    "tone": "",
    "rgb": [234, 224, 200],
    "hsl": [42.4, 44.7, 85.1],
    "groups": [],
    "aliases": ["corn", "camouflage-green", "bubble-gum", "bright-cerulean", "boston-university-red", "bole", "blush", "blue-violet"]
}, {
    "bg": "#88D8C0",
    "fg": "#000000",
    "name": "Pearl Aqua",
    "kebab": "pearl-aqua",
    "tone": "",
    "rgb": [136, 216, 192],
    "hsl": [162, 50.6, 69],
    "groups": [],
    "aliases": ["cornell-red", "bright-green", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "boston-university-red", "corn", "camouflage-green", "bubble-gum", "bright-cerulean"]
}, {
    "bg": "#E6E200",
    "fg": "#000000",
    "name": "Peridot",
    "kebab": "peridot",
    "tone": "",
    "rgb": [230, 226, 0],
    "hsl": [59, 100, 45.1],
    "groups": [],
    "aliases": ["cornell-red", "bright-green", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "boston-university-red"]
}, {
    "bg": "#CCCCFF",
    "fg": "#000000",
    "name": "Periwinkle",
    "kebab": "periwinkle",
    "tone": "",
    "rgb": [204, 204, 255],
    "hsl": [240, 100, 90],
    "groups": [],
    "aliases": ["cornflower", "canary-yellow", "bubbles", "bright-green", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "boston-university-red", "bright-cerulean", "canary", "bubble-gum", "camouflage-green", "cornell-red"]
}, {
    "bg": "#1C39BB",
    "fg": "#FFFFFF",
    "name": "Persian blue",
    "kebab": "persian-blue",
    "tone": "",
    "rgb": [28, 57, 187],
    "hsl": [229.1, 74, 42.2],
    "groups": [],
    "aliases": ["cornflower", "canary-yellow", "bubbles", "bright-green", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "boston-university-red", "bright-cerulean", "canary", "bubble-gum", "camouflage-green"]
}, {
    "bg": "#32127A",
    "fg": "#FFFFFF",
    "name": "Persian indigo",
    "kebab": "persian-indigo",
    "tone": "",
    "rgb": [50, 18, 122],
    "hsl": [258.5, 74.3, 27.5],
    "groups": [],
    "aliases": ["cornflower-blue", "canary", "bubbles", "bright-green", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "boston-university-red", "bright-cerulean", "bubble-gum", "cornflower", "canary-yellow", "camouflage-green"]
}, {
    "bg": "#D99058",
    "fg": "#000000",
    "name": "Persian orange",
    "kebab": "persian-orange",
    "tone": "",
    "rgb": [217, 144, 88],
    "hsl": [26, 62.9, 59.8],
    "groups": [],
    "aliases": ["cornflower-blue", "canary", "bubbles", "bright-green", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "boston-university-red", "bright-cerulean", "bubble-gum"]
}, {
    "bg": "#F77FBE",
    "fg": "#000000",
    "name": "Persian pink",
    "kebab": "persian-pink",
    "tone": "",
    "rgb": [247, 127, 190],
    "hsl": [328.5, 88.2, 73.3],
    "groups": [],
    "aliases": ["cornsilk", "canary-yellow", "bubbles", "bright-green", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "boston-university-red", "bright-cerulean", "cornflower-blue", "canary", "bubble-gum"]
}, {
    "bg": "#701C1C",
    "fg": "#FFFFFF",
    "name": "Persian plum",
    "kebab": "persian-plum",
    "tone": "",
    "rgb": [112, 28, 28],
    "hsl": [0, 60, 27.5],
    "groups": [],
    "aliases": ["cornsilk", "canary-yellow", "bubbles", "bright-green", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "boston-university-red", "bright-cerulean"]
}, {
    "bg": "#CC3333",
    "fg": "#FFFFFF",
    "name": "Persian red",
    "kebab": "persian-red",
    "tone": "",
    "rgb": [204, 51, 51],
    "hsl": [0, 60, 50],
    "groups": [],
    "aliases": ["cosmic-latte", "candy-apple-red", "buff", "bright-green", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "boston-university-red", "bubbles", "bright-cerulean", "canary-yellow", "cornsilk"]
}, {
    "bg": "#FE28A2",
    "fg": "#FFFFFF",
    "name": "Persian rose",
    "kebab": "persian-rose",
    "tone": "",
    "rgb": [254, 40, 162],
    "hsl": [325.8, 99.1, 57.6],
    "groups": [],
    "aliases": ["cosmic-latte", "candy-apple-red", "buff", "bright-green", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "boston-university-red", "bubbles", "bright-cerulean", "canary-yellow"]
}, {
    "bg": "#DF00FF",
    "fg": "#FFFFFF",
    "name": "Phlox",
    "kebab": "phlox",
    "tone": "",
    "rgb": [223, 0, 255],
    "hsl": [292.5, 100, 50],
    "groups": [],
    "aliases": ["cotton-candy", "candy-apple-red", "buff", "bright-green", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "boston-university-red", "bubbles", "bright-cerulean", "cosmic-latte", "canary-yellow"]
}, {
    "bg": "#000F89",
    "fg": "#FFFFFF",
    "name": "Phthalo blue",
    "kebab": "phthalo-blue",
    "tone": "",
    "rgb": [0, 15, 137],
    "hsl": [233.4, 100, 26.9],
    "groups": [],
    "aliases": ["cotton-candy", "candy-apple-red", "buff", "bright-green", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "boston-university-red", "bubbles", "bright-cerulean"]
}, {
    "bg": "#123524",
    "fg": "#FFFFFF",
    "name": "Phthalo green",
    "kebab": "phthalo-green",
    "tone": "",
    "rgb": [18, 53, 36],
    "hsl": [150.9, 49.3, 13.9],
    "groups": [],
    "aliases": ["cream", "candy-pink", "buff", "bright-green", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "boston-university-red", "candy-apple-red", "bubbles", "bright-cerulean", "cotton-candy"]
}, {
    "bg": "#FDDDE6",
    "fg": "#000000",
    "name": "Piggy pink",
    "kebab": "piggy-pink",
    "tone": "",
    "rgb": [253, 221, 230],
    "hsl": [343.1, 88.9, 92.9],
    "groups": [],
    "aliases": ["cream", "candy-pink", "buff", "bright-green", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "boston-university-red", "candy-apple-red", "bubbles", "bright-cerulean"]
}, {
    "bg": "#01796F",
    "fg": "#FFFFFF",
    "name": "Pine green",
    "kebab": "pine-green",
    "tone": "",
    "rgb": [1, 121, 111],
    "hsl": [175, 98.4, 23.9],
    "groups": [],
    "aliases": ["crimson", "candy-pink", "buff", "bright-green", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "boston-university-red", "cream", "candy-apple-red", "bubbles", "bright-cerulean"]
}, {
    "bg": "#FFC0CB",
    "fg": "#000000",
    "name": "Pink",
    "kebab": "pink",
    "tone": "",
    "rgb": [255, 192, 203],
    "hsl": [349.5, 100, 87.6],
    "groups": [],
    "aliases": ["crimson", "candy-pink", "buff", "bright-green", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "boston-university-red"]
}, {
    "bg": "#FC74FD",
    "fg": "#000000",
    "name": "Pink Flamingo",
    "kebab": "pink-flamingo",
    "tone": "",
    "rgb": [252, 116, 253],
    "hsl": [299.6, 97.2, 72.4],
    "groups": [],
    "aliases": ["crimson-red", "capri", "bulgarian-rose", "bright-lavender", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "bright-green", "boston-university-red", "buff", "candy-pink", "crimson"]
}, {
    "bg": "#F78FA7",
    "fg": "#000000",
    "name": "Pink Sherbet",
    "kebab": "pink-sherbet",
    "tone": "",
    "rgb": [247, 143, 167],
    "hsl": [346.2, 86.7, 76.5],
    "groups": [],
    "aliases": ["crimson-red", "capri", "bulgarian-rose", "bright-lavender", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "bright-green", "boston-university-red", "buff", "candy-pink"]
}, {
    "bg": "#E7ACCF",
    "fg": "#000000",
    "name": "Pink pearl",
    "kebab": "pink-pearl",
    "tone": "",
    "rgb": [231, 172, 207],
    "hsl": [324.4, 55.1, 79],
    "groups": [],
    "aliases": ["crimson-glory", "capri", "bulgarian-rose", "bright-lavender", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "bright-green", "boston-university-red", "buff", "crimson-red", "candy-pink"]
}, {
    "bg": "#93C572",
    "fg": "#000000",
    "name": "Pistachio",
    "kebab": "pistachio",
    "tone": "",
    "rgb": [147, 197, 114],
    "hsl": [96.1, 41.7, 61],
    "groups": [],
    "aliases": ["crimson-glory", "capri", "bulgarian-rose", "bright-lavender", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "bright-green", "boston-university-red", "buff"]
}, {
    "bg": "#E5E4E2",
    "fg": "#000000",
    "name": "Platinum",
    "kebab": "platinum",
    "tone": "",
    "rgb": [229, 228, 226],
    "hsl": [40, 5.5, 89.2],
    "groups": [],
    "aliases": ["cyan"]
}, {
    "bg": "#DDA0DD",
    "fg": "#000000",
    "name": "Plum",
    "kebab": "plum",
    "tone": "",
    "rgb": [221, 160, 221],
    "hsl": [300, 47.3, 74.7],
    "groups": [],
    "aliases": ["carnelian", "burnt-sienna", "bright-pink", "boysenberry", "bondi-blue", "blush", "blue-violet", "bright-maroon", "bottle-green", "bole", "burnt-orange"]
}, {
    "bg": "#FF5A36",
    "fg": "#000000",
    "name": "Portland Orange",
    "kebab": "portland-orange",
    "tone": "",
    "rgb": [255, 90, 54],
    "hsl": [10.7, 100, 60.6],
    "groups": [],
    "aliases": ["dandelion"]
}, {
    "bg": "#B0E0E6",
    "fg": "#000000",
    "name": "Powder blue",
    "kebab": "powder-blue",
    "tone": "",
    "rgb": [176, 224, 230],
    "hsl": [186.7, 51.9, 79.6],
    "groups": [],
    "aliases": ["dark-blue"]
}, {
    "bg": "#FF8F00",
    "fg": "#000000",
    "name": "Princeton orange",
    "kebab": "princeton-orange",
    "tone": "",
    "rgb": [255, 143, 0],
    "hsl": [33.6, 100, 50],
    "groups": [],
    "aliases": ["dark-brown"]
}, {
    "bg": "#003153",
    "fg": "#FFFFFF",
    "name": "Prussian blue",
    "kebab": "prussian-blue",
    "tone": "",
    "rgb": [0, 49, 83],
    "hsl": [204.6, 100, 16.3],
    "groups": [],
    "aliases": ["dark-byzantium"]
}, {
    "bg": "#DF00FF",
    "fg": "#FFFFFF",
    "name": "Psychedelic purple",
    "kebab": "psychedelic-purple",
    "tone": "",
    "rgb": [223, 0, 255],
    "hsl": [292.5, 100, 50],
    "groups": [],
    "aliases": ["cornell-red", "bright-green", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "boston-university-red"]
}, {
    "bg": "#CC8899",
    "fg": "#000000",
    "name": "Puce",
    "kebab": "puce",
    "tone": "",
    "rgb": [204, 136, 153],
    "hsl": [345, 40, 66.7],
    "groups": [],
    "aliases": ["dark-cerulean"]
}, {
    "bg": "#FF7518",
    "fg": "#000000",
    "name": "Pumpkin",
    "kebab": "pumpkin",
    "tone": "",
    "rgb": [255, 117, 24],
    "hsl": [24.2, 100, 54.7],
    "groups": [],
    "aliases": ["dark-chestnut"]
}, {
    "bg": "#800080",
    "fg": "#FFFFFF",
    "name": "Purple",
    "kebab": "purple",
    "tone": "",
    "rgb": [128, 0, 128],
    "hsl": [300, 100, 25.1],
    "groups": [],
    "aliases": ["cinnamon", "cadet", "brilliant-lavender", "brass", "bone", "bole", "blush", "blue-violet", "brandeis-blue", "bondi-blue", "bright-ube"]
}, {
    "bg": "#69359C",
    "fg": "#FFFFFF",
    "name": "Purple Heart",
    "kebab": "purple-heart",
    "tone": "",
    "rgb": [105, 53, 156],
    "hsl": [270.3, 49.3, 41],
    "groups": [],
    "aliases": ["dark-cyan"]
}, {
    "bg": "#9D81BA",
    "fg": "#000000",
    "name": "Purple Mountains Majesty",
    "kebab": "purple-mountains-majesty",
    "tone": "",
    "rgb": [157, 129, 186],
    "hsl": [269.5, 29.2, 61.8],
    "groups": [],
    "aliases": ["dark-electric-blue"]
}, {
    "bg": "#9678B6",
    "fg": "#000000",
    "name": "Purple mountain majesty",
    "kebab": "purple-mountain-majesty",
    "tone": "",
    "rgb": [150, 120, 182],
    "hsl": [269, 29.8, 59.2],
    "groups": [],
    "aliases": ["dark-goldenrod"]
}, {
    "bg": "#FE4EDA",
    "fg": "#000000",
    "name": "Purple pizzazz",
    "kebab": "purple-pizzazz",
    "tone": "",
    "rgb": [254, 78, 218],
    "hsl": [312.3, 98.9, 65.1],
    "groups": [],
    "aliases": ["dark-gray"]
}, {
    "bg": "#50404D",
    "fg": "#FFFFFF",
    "name": "Purple taupe",
    "kebab": "purple-taupe",
    "tone": "",
    "rgb": [80, 64, 77],
    "hsl": [311.3, 11.1, 28.2],
    "groups": [],
    "aliases": ["dark-green"]
}, {
    "bg": "#E32636",
    "fg": "#FFFFFF",
    "name": "Rose madder",
    "kebab": "rose-madder",
    "tone": "",
    "rgb": [227, 38, 54],
    "hsl": [354.9, 77.1, 52],
    "groups": [],
    "aliases": ["alizarin-crimson", "rose-gold", "rose-ebony", "rose-bonbon", "rose", "robins-egg-blue", "rifle-green", "rich-maroon", "rich-lilac", "rich-electric-blue", "rich-carmine", "rich-black", "red-violet", "red-brown", "red-orange", "red", "razzmatazz", "razzle-dazzle-rose", "raw-sienna", "raspberry-rose", "raspberry-pink", "raspberry-glace", "raspberry", "radical-red", "rackley", "dark-green"]
}, {
    "bg": "#FF66CC",
    "fg": "#000000",
    "name": "Rose pink",
    "kebab": "rose-pink",
    "tone": "",
    "rgb": [255, 102, 204],
    "hsl": [320, 100, 70],
    "groups": [],
    "aliases": ["dark-jungle-green"]
}, {
    "bg": "#AA98A9",
    "fg": "#000000",
    "name": "Rose quartz",
    "kebab": "rose-quartz",
    "tone": "",
    "rgb": [170, 152, 169],
    "hsl": [303.3, 9.6, 63.1],
    "groups": [],
    "aliases": ["dark-khaki"]
}, {
    "bg": "#905D5D",
    "fg": "#FFFFFF",
    "name": "Rose taupe",
    "kebab": "rose-taupe",
    "tone": "",
    "rgb": [144, 93, 93],
    "hsl": [0, 21.5, 46.5],
    "groups": [],
    "aliases": ["dark-lava"]
}, {
    "bg": "#AB4E52",
    "fg": "#FFFFFF",
    "name": "Rose vale",
    "kebab": "rose-vale",
    "tone": "",
    "rgb": [171, 78, 82],
    "hsl": [357.4, 37.3, 48.8],
    "groups": [],
    "aliases": ["dark-lavender"]
}, {
    "bg": "#65000B",
    "fg": "#FFFFFF",
    "name": "Rosewood",
    "kebab": "rosewood",
    "tone": "",
    "rgb": [101, 0, 11],
    "hsl": [353.5, 100, 19.8],
    "groups": [],
    "aliases": ["dark-magenta"]
}, {
    "bg": "#D40000",
    "fg": "#FFFFFF",
    "name": "Rosso corsa",
    "kebab": "rosso-corsa",
    "tone": "",
    "rgb": [212, 0, 0],
    "hsl": [0, 100, 41.6],
    "groups": [],
    "aliases": ["dark-midnight-blue"]
}, {
    "bg": "#BC8F8F",
    "fg": "#000000",
    "name": "Rosy brown",
    "kebab": "rosy-brown",
    "tone": "",
    "rgb": [188, 143, 143],
    "hsl": [0, 25.1, 64.9],
    "groups": [],
    "aliases": ["dark-olive-green"]
}, {
    "bg": "#0038A8",
    "fg": "#FFFFFF",
    "name": "Royal azure",
    "kebab": "royal-azure",
    "tone": "",
    "rgb": [0, 56, 168],
    "hsl": [220, 100, 32.9],
    "groups": [],
    "aliases": ["dark-orange"]
}, {
    "bg": "#4169E1",
    "fg": "#FFFFFF",
    "name": "Royal blue",
    "kebab": "royal-blue",
    "tone": "",
    "rgb": [65, 105, 225],
    "hsl": [225, 72.7, 56.9],
    "groups": [],
    "aliases": ["dark-orchid"]
}, {
    "bg": "#CA2C92",
    "fg": "#FFFFFF",
    "name": "Royal fuchsia",
    "kebab": "royal-fuchsia",
    "tone": "",
    "rgb": [202, 44, 146],
    "hsl": [321.3, 64.2, 48.2],
    "groups": [],
    "aliases": ["dark-pastel-blue"]
}, {
    "bg": "#7851A9",
    "fg": "#FFFFFF",
    "name": "Royal purple",
    "kebab": "royal-purple",
    "tone": "",
    "rgb": [120, 81, 169],
    "hsl": [266.6, 35.2, 49],
    "groups": [],
    "aliases": ["dark-pastel-green"]
}, {
    "bg": "#E0115F",
    "fg": "#FFFFFF",
    "name": "Ruby",
    "kebab": "ruby",
    "tone": "",
    "rgb": [224, 17, 95],
    "hsl": [337.4, 85.9, 47.3],
    "groups": [],
    "aliases": ["dark-pastel-purple"]
}, {
    "bg": "#FF0028",
    "fg": "#FFFFFF",
    "name": "Ruddy",
    "kebab": "ruddy",
    "tone": "",
    "rgb": [255, 0, 40],
    "hsl": [350.6, 100, 50],
    "groups": [],
    "aliases": ["dark-pastel-red"]
}, {
    "bg": "#BB6528",
    "fg": "#FFFFFF",
    "name": "Ruddy brown",
    "kebab": "ruddy-brown",
    "tone": "",
    "rgb": [187, 101, 40],
    "hsl": [24.9, 64.8, 44.5],
    "groups": [],
    "aliases": ["dark-pink"]
}, {
    "bg": "#E18E96",
    "fg": "#000000",
    "name": "Ruddy pink",
    "kebab": "ruddy-pink",
    "tone": "",
    "rgb": [225, 142, 150],
    "hsl": [354.2, 58, 72],
    "groups": [],
    "aliases": ["dark-powder-blue"]
}, {
    "bg": "#A81C07",
    "fg": "#FFFFFF",
    "name": "Rufous",
    "kebab": "rufous",
    "tone": "",
    "rgb": [168, 28, 7],
    "hsl": [7.8, 92, 34.3],
    "groups": [],
    "aliases": ["dark-raspberry"]
}, {
    "bg": "#80461B",
    "fg": "#FFFFFF",
    "name": "Russet",
    "kebab": "russet",
    "tone": "",
    "rgb": [128, 70, 27],
    "hsl": [25.5, 65.2, 30.4],
    "groups": [],
    "aliases": ["dark-red"]
}, {
    "bg": "#B7410E",
    "fg": "#FFFFFF",
    "name": "Rust",
    "kebab": "rust",
    "tone": "",
    "rgb": [183, 65, 14],
    "hsl": [18.1, 85.8, 38.6],
    "groups": [],
    "aliases": ["dark-salmon"]
}, {
    "bg": "#00563F",
    "fg": "#FFFFFF",
    "name": "Sacramento State green",
    "kebab": "sacramento-state-green",
    "tone": "",
    "rgb": [0, 86, 63],
    "hsl": [164, 100, 16.9],
    "groups": [],
    "aliases": ["dark-scarlet"]
}, {
    "bg": "#8B4513",
    "fg": "#FFFFFF",
    "name": "Saddle brown",
    "kebab": "saddle-brown",
    "tone": "",
    "rgb": [139, 69, 19],
    "hsl": [25, 75.9, 31],
    "groups": [],
    "aliases": ["dark-sea-green"]
}, {
    "bg": "#FF6700",
    "fg": "#000000",
    "name": "Safety orange",
    "kebab": "safety-orange",
    "tone": "",
    "rgb": [255, 103, 0],
    "hsl": [24.2, 100, 50],
    "groups": [],
    "aliases": ["dark-sienna"]
}, {
    "bg": "#F4C430",
    "fg": "#000000",
    "name": "Saffron",
    "kebab": "saffron",
    "tone": "",
    "rgb": [244, 196, 48],
    "hsl": [45.3, 89.9, 57.3],
    "groups": [],
    "aliases": ["dark-slate-blue"]
}, {
    "bg": "#23297A",
    "fg": "#FFFFFF",
    "name": "Saint Patrick Blue",
    "kebab": "saint-patrick-blue",
    "tone": "",
    "rgb": [35, 41, 122],
    "hsl": [235.9, 55.4, 30.8],
    "groups": [],
    "aliases": ["dark-slate-gray"]
}, {
    "bg": "#FF8C69",
    "fg": "#000000",
    "name": "Salmon",
    "kebab": "salmon",
    "tone": "",
    "rgb": [255, 140, 105],
    "hsl": [14, 100, 70.6],
    "groups": [],
    "aliases": ["dark-spring-green"]
}, {
    "bg": "#FF91A4",
    "fg": "#000000",
    "name": "Salmon pink",
    "kebab": "salmon-pink",
    "tone": "",
    "rgb": [255, 145, 164],
    "hsl": [349.6, 100, 78.4],
    "groups": [],
    "aliases": ["dark-tan"]
}, {
    "bg": "#C2B280",
    "fg": "#000000",
    "name": "Sand",
    "kebab": "sand",
    "tone": "",
    "rgb": [194, 178, 128],
    "hsl": [45.5, 35.1, 63.1],
    "groups": [],
    "aliases": ["dark-tangerine"]
}, {
    "bg": "#967117",
    "fg": "#FFFFFF",
    "name": "Sand dune",
    "kebab": "sand-dune",
    "tone": "",
    "rgb": [150, 113, 23],
    "hsl": [42.5, 73.4, 33.9],
    "groups": [],
    "aliases": ["dark-taupe"]
}, {
    "bg": "#ECD540",
    "fg": "#000000",
    "name": "Sandstorm",
    "kebab": "sandstorm",
    "tone": "",
    "rgb": [236, 213, 64],
    "hsl": [52, 81.9, 58.8],
    "groups": [],
    "aliases": ["dark-terra-cotta"]
}, {
    "bg": "#F4A460",
    "fg": "#000000",
    "name": "Sandy brown",
    "kebab": "sandy-brown",
    "tone": "",
    "rgb": [244, 164, 96],
    "hsl": [27.6, 87.1, 66.7],
    "groups": [],
    "aliases": ["dark-turquoise"]
}, {
    "bg": "#967117",
    "fg": "#FFFFFF",
    "name": "Sandy taupe",
    "kebab": "sandy-taupe",
    "tone": "",
    "rgb": [150, 113, 23],
    "hsl": [42.5, 73.4, 33.9],
    "groups": [],
    "aliases": ["dark-taupe"]
}, {
    "bg": "#507D2A",
    "fg": "#FFFFFF",
    "name": "Sap green",
    "kebab": "sap-green",
    "tone": "",
    "rgb": [80, 125, 42],
    "hsl": [92.5, 49.7, 32.7],
    "groups": [],
    "aliases": ["dartmouth-green"]
}, {
    "bg": "#0F52BA",
    "fg": "#FFFFFF",
    "name": "Sapphire",
    "kebab": "sapphire",
    "tone": "",
    "rgb": [15, 82, 186],
    "hsl": [216.5, 85.1, 39.4],
    "groups": [],
    "aliases": ["davy-grey"]
}, {
    "bg": "#CBA135",
    "fg": "#000000",
    "name": "Satin sheen gold",
    "kebab": "satin-sheen-gold",
    "tone": "",
    "rgb": [203, 161, 53],
    "hsl": [43.2, 59.1, 50.2],
    "groups": [],
    "aliases": ["debian-red"]
}, {
    "bg": "#FF2400",
    "fg": "#FFFFFF",
    "name": "Scarlet",
    "kebab": "scarlet",
    "tone": "",
    "rgb": [255, 36, 0],
    "hsl": [8.5, 100, 50],
    "groups": [],
    "aliases": ["deep-carmine"]
}, {
    "bg": "#FFD800",
    "fg": "#000000",
    "name": "School bus yellow",
    "kebab": "school-bus-yellow",
    "tone": "",
    "rgb": [255, 216, 0],
    "hsl": [50.8, 100, 50],
    "groups": [],
    "aliases": ["deep-carmine-pink"]
}, {
    "bg": "#76FF7A",
    "fg": "#000000",
    "name": "Screamin Green",
    "kebab": "screamin-green",
    "tone": "",
    "rgb": [118, 255, 122],
    "hsl": [121.8, 100, 73.1],
    "groups": [],
    "aliases": ["deep-carrot-orange"]
}, {
    "bg": "#006994",
    "fg": "#FFFFFF",
    "name": "Sea blue",
    "kebab": "sea-blue",
    "tone": "",
    "rgb": [0, 105, 148],
    "hsl": [197.4, 100, 29],
    "groups": [],
    "aliases": ["deep-cerise"]
}, {
    "bg": "#2E8B57",
    "fg": "#FFFFFF",
    "name": "Sea green",
    "kebab": "sea-green",
    "tone": "",
    "rgb": [46, 139, 87],
    "hsl": [146.5, 50.3, 36.3],
    "groups": [],
    "aliases": ["deep-champagne"]
}, {
    "bg": "#321414",
    "fg": "#FFFFFF",
    "name": "Seal brown",
    "kebab": "seal-brown",
    "tone": "",
    "rgb": [50, 20, 20],
    "hsl": [0, 42.9, 13.7],
    "groups": [],
    "aliases": ["deep-chestnut"]
}, {
    "bg": "#FFF5EE",
    "fg": "#000000",
    "name": "Seashell",
    "kebab": "seashell",
    "tone": "",
    "rgb": [255, 245, 238],
    "hsl": [24.7, 100, 96.7],
    "groups": [],
    "aliases": ["deep-coffee"]
}, {
    "bg": "#FFBA00",
    "fg": "#000000",
    "name": "Selective yellow",
    "kebab": "selective-yellow",
    "tone": "",
    "rgb": [255, 186, 0],
    "hsl": [43.8, 100, 50],
    "groups": [],
    "aliases": ["deep-fuchsia"]
}, {
    "bg": "#704214",
    "fg": "#FFFFFF",
    "name": "Sepia",
    "kebab": "sepia",
    "tone": "",
    "rgb": [112, 66, 20],
    "hsl": [30, 69.7, 25.9],
    "groups": [],
    "aliases": ["deep-jungle-green"]
}, {
    "bg": "#8A795D",
    "fg": "#FFFFFF",
    "name": "Shadow",
    "kebab": "shadow",
    "tone": "",
    "rgb": [138, 121, 93],
    "hsl": [37.3, 19.5, 45.3],
    "groups": [],
    "aliases": ["deep-lilac"]
}, {
    "bg": "#45CEA2",
    "fg": "#000000",
    "name": "Shamrock",
    "kebab": "shamrock",
    "tone": "",
    "rgb": [69, 206, 162],
    "hsl": [160.7, 58.3, 53.9],
    "groups": [],
    "aliases": ["deep-magenta"]
}, {
    "bg": "#009E60",
    "fg": "#FFFFFF",
    "name": "Shamrock green",
    "kebab": "shamrock-green",
    "tone": "",
    "rgb": [0, 158, 96],
    "hsl": [156.5, 100, 31],
    "groups": [],
    "aliases": ["deep-peach"]
}, {
    "bg": "#FC0FC0",
    "fg": "#FFFFFF",
    "name": "Shocking pink",
    "kebab": "shocking-pink",
    "tone": "",
    "rgb": [252, 15, 192],
    "hsl": [315.2, 97.5, 52.4],
    "groups": [],
    "aliases": ["deep-pink"]
}, {
    "bg": "#882D17",
    "fg": "#FFFFFF",
    "name": "Sienna",
    "kebab": "sienna",
    "tone": "",
    "rgb": [136, 45, 23],
    "hsl": [11.7, 71.1, 31.2],
    "groups": [],
    "aliases": ["deep-saffron"]
}, {
    "bg": "#C0C0C0",
    "fg": "#000000",
    "name": "Silver",
    "kebab": "silver",
    "tone": "",
    "rgb": [192, 192, 192],
    "hsl": [0, 0, 75.3],
    "groups": [],
    "aliases": ["deep-sky-blue"]
}, {
    "bg": "#CB410B",
    "fg": "#FFFFFF",
    "name": "Sinopia",
    "kebab": "sinopia",
    "tone": "",
    "rgb": [203, 65, 11],
    "hsl": [16.9, 89.7, 42],
    "groups": [],
    "aliases": ["denim"]
}, {
    "bg": "#007474",
    "fg": "#FFFFFF",
    "name": "Skobeloff",
    "kebab": "skobeloff",
    "tone": "",
    "rgb": [0, 116, 116],
    "hsl": [180, 100, 22.7],
    "groups": [],
    "aliases": ["desert"]
}, {
    "bg": "#87CEEB",
    "fg": "#000000",
    "name": "Sky blue",
    "kebab": "sky-blue",
    "tone": "",
    "rgb": [135, 206, 235],
    "hsl": [197.4, 71.4, 72.5],
    "groups": [],
    "aliases": ["desert-sand"]
}, {
    "bg": "#CF71AF",
    "fg": "#000000",
    "name": "Sky magenta",
    "kebab": "sky-magenta",
    "tone": "",
    "rgb": [207, 113, 175],
    "hsl": [320.4, 49.5, 62.7],
    "groups": [],
    "aliases": ["dim-gray"]
}, {
    "bg": "#6A5ACD",
    "fg": "#FFFFFF",
    "name": "Slate blue",
    "kebab": "slate-blue",
    "tone": "",
    "rgb": [106, 90, 205],
    "hsl": [248.3, 53.5, 57.8],
    "groups": [],
    "aliases": ["dodger-blue"]
}, {
    "bg": "#708090",
    "fg": "#FFFFFF",
    "name": "Slate gray",
    "kebab": "slate-gray",
    "tone": "",
    "rgb": [112, 128, 144],
    "hsl": [210, 12.6, 50.2],
    "groups": [],
    "aliases": ["dogwood-rose"]
}, {
    "bg": "#003399",
    "fg": "#FFFFFF",
    "name": "Smalt",
    "kebab": "smalt",
    "tone": "",
    "rgb": [0, 51, 153],
    "hsl": [220, 100, 30],
    "groups": [],
    "aliases": ["dollar-bill"]
}, {
    "bg": "#933D41",
    "fg": "#FFFFFF",
    "name": "Smokey topaz",
    "kebab": "smokey-topaz",
    "tone": "",
    "rgb": [147, 61, 65],
    "hsl": [357.2, 41.3, 40.8],
    "groups": [],
    "aliases": ["drab"]
}, {
    "bg": "#100C08",
    "fg": "#FFFFFF",
    "name": "Smoky black",
    "kebab": "smoky-black",
    "tone": "",
    "rgb": [16, 12, 8],
    "hsl": [30, 33.3, 4.7],
    "groups": [],
    "aliases": ["duke-blue"]
}, {
    "bg": "#FFFAFA",
    "fg": "#000000",
    "name": "Snow",
    "kebab": "snow",
    "tone": "",
    "rgb": [255, 250, 250],
    "hsl": [0, 100, 99],
    "groups": [],
    "aliases": ["earth-yellow"]
}, {
    "bg": "#0FC0FC",
    "fg": "#000000",
    "name": "Spiro Disco Ball",
    "kebab": "spiro-disco-ball",
    "tone": "",
    "rgb": [15, 192, 252],
    "hsl": [195.2, 97.5, 52.4],
    "groups": [],
    "aliases": ["ecru"]
}, {
    "bg": "#A7FC00",
    "fg": "#000000",
    "name": "Spring bud",
    "kebab": "spring-bud",
    "tone": "",
    "rgb": [167, 252, 0],
    "hsl": [80.2, 100, 49.4],
    "groups": [],
    "aliases": ["eggplant"]
}, {
    "bg": "#00FF7F",
    "fg": "#000000",
    "name": "Spring green",
    "kebab": "spring-green",
    "tone": "",
    "rgb": [0, 255, 127],
    "hsl": [149.9, 100, 50],
    "groups": [],
    "aliases": ["eggshell"]
}, {
    "bg": "#4682B4",
    "fg": "#FFFFFF",
    "name": "Steel blue",
    "kebab": "steel-blue",
    "tone": "",
    "rgb": [70, 130, 180],
    "hsl": [207.3, 44, 49],
    "groups": [],
    "aliases": ["egyptian-blue"]
}, {
    "bg": "#FADA5E",
    "fg": "#000000",
    "name": "Stil de grain yellow",
    "kebab": "stil-de-grain-yellow",
    "tone": "",
    "rgb": [250, 218, 94],
    "hsl": [47.7, 94, 67.5],
    "groups": [],
    "aliases": ["bright-green", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "boston-university-red"]
}, {
    "bg": "#990000",
    "fg": "#FFFFFF",
    "name": "Stizza",
    "kebab": "stizza",
    "tone": "",
    "rgb": [153, 0, 0],
    "hsl": [0, 100, 30],
    "groups": [],
    "aliases": ["electric-crimson"]
}, {
    "bg": "#008080",
    "fg": "#FFFFFF",
    "name": "Stormcloud",
    "kebab": "stormcloud",
    "tone": "",
    "rgb": [0, 128, 128],
    "hsl": [180, 100, 25.1],
    "groups": [],
    "aliases": ["electric-cyan", "aqua", "cyan", "electric-crimson", "electric-blue", "egyptian-blue", "eggshell", "eggplant", "ecru", "earth-yellow", "duke-blue", "drab", "dollar-bill", "dogwood-rose", "dodger-blue", "dim-gray", "desert-sand", "desert", "denim", "deep-sky-blue", "deep-saffron", "deep-pink", "deep-peach", "deep-magenta", "deep-lilac", "deep-jungle-green", "deep-fuchsia", "deep-coffee", "deep-chestnut", "deep-champagne", "deep-cerise", "deep-carrot-orange", "deep-carmine-pink", "deep-carmine", "debian-red", "davy-grey", "dartmouth-green", "dark-violet", "dark-turquoise", "dark-terra-cotta", "dark-taupe", "dark-tangerine", "dark-tan", "dark-spring-green", "dark-slate-gray", "dark-slate-blue", "dark-sienna", "dark-sea-green", "dark-scarlet", "dark-salmon", "dark-red", "dark-raspberry", "dark-powder-blue", "dark-pink", "dark-pastel-red", "dark-pastel-purple", "dark-pastel-green", "dark-pastel-blue", "dark-orchid", "dark-orange", "dark-olive-green", "dark-midnight-blue", "dark-magenta", "dark-lavender", "dark-lava", "dark-khaki", "dark-jungle-green", "dark-green", "dark-gray", "dark-goldenrod", "dark-electric-blue", "dark-cyan", "dark-coral", "dark-chestnut", "dark-cerulean", "dark-candy-apple-red", "dark-byzantium", "dark-brown", "dark-blue", "dandelion", "daffodil", "capri", "bulgarian-rose", "bright-lavender", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "bright-green", "boston-university-red", "buff"]
}, {
    "bg": "#E4D96F",
    "fg": "#000000",
    "name": "Straw",
    "kebab": "straw",
    "tone": "",
    "rgb": [228, 217, 111],
    "hsl": [54.4, 68.4, 66.5],
    "groups": [],
    "aliases": ["electric-cyan", "aqua", "cyan", "electric-crimson", "electric-blue", "egyptian-blue", "eggshell", "eggplant", "ecru", "earth-yellow", "duke-blue", "drab", "dollar-bill", "dogwood-rose", "dodger-blue", "dim-gray", "desert-sand", "desert", "denim", "deep-sky-blue", "deep-saffron", "deep-pink", "deep-peach", "deep-magenta", "deep-lilac", "deep-jungle-green", "deep-fuchsia", "deep-coffee", "deep-chestnut", "deep-champagne", "deep-cerise", "deep-carrot-orange", "deep-carmine-pink", "deep-carmine", "debian-red", "davy-grey", "dartmouth-green", "dark-violet", "dark-turquoise", "dark-terra-cotta", "dark-taupe", "dark-tangerine", "dark-tan", "dark-spring-green", "dark-slate-gray", "dark-slate-blue", "dark-sienna", "dark-sea-green", "dark-scarlet", "dark-salmon", "dark-red", "dark-raspberry", "dark-powder-blue", "dark-pink", "dark-pastel-red", "dark-pastel-purple", "dark-pastel-green", "dark-pastel-blue", "dark-orchid", "dark-orange", "dark-olive-green", "dark-midnight-blue", "dark-magenta", "dark-lavender", "dark-lava", "dark-khaki", "dark-jungle-green", "dark-green", "dark-gray", "dark-goldenrod", "dark-electric-blue", "dark-cyan", "dark-coral", "dark-chestnut", "dark-cerulean", "dark-candy-apple-red", "dark-byzantium", "dark-brown", "dark-blue", "dandelion", "daffodil", "capri", "bulgarian-rose", "bright-lavender", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "bright-green", "boston-university-red", "buff"]
}, {
    "bg": "#FFCC33",
    "fg": "#000000",
    "name": "Sunglow",
    "kebab": "sunglow",
    "tone": "",
    "rgb": [255, 204, 51],
    "hsl": [45, 100, 60],
    "groups": [],
    "aliases": ["electric-green", "caput-mortuum", "bulgarian-rose", "bright-lavender", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "bright-green", "boston-university-red", "capri", "buff", "electric-cyan", "aqua", "cyan", "electric-crimson", "electric-blue", "egyptian-blue", "eggshell", "eggplant", "ecru", "earth-yellow", "duke-blue", "drab", "dollar-bill", "dogwood-rose", "dodger-blue", "dim-gray", "desert-sand", "desert", "denim", "deep-sky-blue", "deep-saffron", "deep-pink", "deep-peach", "deep-magenta", "deep-lilac", "deep-jungle-green", "deep-fuchsia", "deep-coffee", "deep-chestnut", "deep-champagne", "deep-cerise", "deep-carrot-orange", "deep-carmine-pink", "deep-carmine", "debian-red", "davy-grey", "dartmouth-green", "dark-violet", "dark-turquoise", "dark-terra-cotta", "dark-taupe", "dark-tangerine", "dark-tan", "dark-spring-green", "dark-slate-gray", "dark-slate-blue", "dark-sienna", "dark-sea-green", "dark-scarlet", "dark-salmon", "dark-red", "dark-raspberry", "dark-powder-blue", "dark-pink", "dark-pastel-red", "dark-pastel-purple", "dark-pastel-green", "dark-pastel-blue", "dark-orchid", "dark-orange", "dark-olive-green", "dark-midnight-blue", "dark-magenta", "dark-lavender", "dark-lava", "dark-khaki", "dark-jungle-green", "dark-green", "dark-gray", "dark-goldenrod", "dark-electric-blue", "dark-cyan", "dark-coral", "dark-chestnut", "dark-cerulean", "dark-candy-apple-red", "dark-byzantium", "dark-brown", "dark-blue", "dandelion", "daffodil"]
}, {
    "bg": "#FAD6A5",
    "fg": "#000000",
    "name": "Sunset",
    "kebab": "sunset",
    "tone": "",
    "rgb": [250, 214, 165],
    "hsl": [34.6, 89.5, 81.4],
    "groups": [],
    "aliases": ["electric-green", "caput-mortuum", "bulgarian-rose", "bright-lavender", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "bright-green", "boston-university-red", "capri", "buff"]
}, {
    "bg": "#FD5E53",
    "fg": "#000000",
    "name": "Sunset Orange",
    "kebab": "sunset-orange",
    "tone": "",
    "rgb": [253, 94, 83],
    "hsl": [3.9, 97.7, 65.9],
    "groups": [],
    "aliases": ["electric-indigo", "caput-mortuum", "bulgarian-rose", "bright-lavender", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "bright-green", "boston-university-red", "electric-green", "capri", "buff"]
}, {
    "bg": "#D2B48C",
    "fg": "#000000",
    "name": "Tan",
    "kebab": "tan",
    "tone": "",
    "rgb": [210, 180, 140],
    "hsl": [34.3, 43.8, 68.6],
    "groups": [],
    "aliases": ["electric-indigo", "caput-mortuum", "bulgarian-rose", "bright-lavender", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "bright-green", "boston-university-red"]
}, {
    "bg": "#F94D00",
    "fg": "#FFFFFF",
    "name": "Tangelo",
    "kebab": "tangelo",
    "tone": "",
    "rgb": [249, 77, 0],
    "hsl": [18.6, 100, 48.8],
    "groups": [],
    "aliases": ["electric-lavender", "cardinal", "burgundy", "bright-lavender", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "bulgarian-rose", "bright-green", "boston-university-red", "caput-mortuum", "electric-indigo"]
}, {
    "bg": "#F28500",
    "fg": "#000000",
    "name": "Tangerine",
    "kebab": "tangerine",
    "tone": "",
    "rgb": [242, 133, 0],
    "hsl": [33, 100, 47.5],
    "groups": [],
    "aliases": ["electric-lavender", "cardinal", "burgundy", "bright-lavender", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "bulgarian-rose", "bright-green", "boston-university-red", "caput-mortuum"]
}, {
    "bg": "#FFCC00",
    "fg": "#000000",
    "name": "Tangerine yellow",
    "kebab": "tangerine-yellow",
    "tone": "",
    "rgb": [255, 204, 0],
    "hsl": [48, 100, 50],
    "groups": [],
    "aliases": ["electric-lime", "cardinal", "burgundy", "bright-lavender", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "bulgarian-rose", "bright-green", "boston-university-red", "electric-lavender", "caput-mortuum"]
}, {
    "bg": "#483C32",
    "fg": "#FFFFFF",
    "name": "Taupe",
    "kebab": "taupe",
    "tone": "",
    "rgb": [72, 60, 50],
    "hsl": [27.3, 18, 23.9],
    "groups": [],
    "aliases": ["electric-lime", "cardinal", "burgundy", "bright-lavender", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "bulgarian-rose", "bright-green", "boston-university-red"]
}, {
    "bg": "#8B8589",
    "fg": "#000000",
    "name": "Taupe gray",
    "kebab": "taupe-gray",
    "tone": "",
    "rgb": [139, 133, 137],
    "hsl": [320, 2.5, 53.3],
    "groups": [],
    "aliases": ["electric-purple", "caribbean-green", "burgundy", "bright-lavender", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "cardinal", "bulgarian-rose", "bright-green", "boston-university-red", "electric-lime"]
}, {
    "bg": "#CD5700",
    "fg": "#FFFFFF",
    "name": "Tawny",
    "kebab": "tawny",
    "tone": "",
    "rgb": [205, 87, 0],
    "hsl": [25.5, 100, 40.2],
    "groups": [],
    "aliases": ["electric-purple", "caribbean-green", "burgundy", "bright-lavender", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "cardinal", "bulgarian-rose", "bright-green", "boston-university-red"]
}, {
    "bg": "#D0F0C0",
    "fg": "#000000",
    "name": "Tea green",
    "kebab": "tea-green",
    "tone": "",
    "rgb": [208, 240, 192],
    "hsl": [100, 61.5, 84.7],
    "groups": [],
    "aliases": ["electric-ultramarine", "caribbean-green", "burgundy", "bright-lavender", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole", "electric-purple", "cardinal", "bulgarian-rose", "bright-green", "boston-university-red"]
}, {
    "bg": "#F4C2C2",
    "fg": "#000000",
    "name": "Tea rose",
    "kebab": "tea-rose",
    "tone": "",
    "rgb": [244, 194, 194],
    "hsl": [0, 69.4, 85.9],
    "groups": [],
    "aliases": ["electric-ultramarine", "caribbean-green", "burgundy", "bright-lavender", "bottle-green", "bondi-blue", "blush", "blue-violet", "bole"]
}, {
    "bg": "#008080",
    "fg": "#FFFFFF",
    "name": "Teal",
    "kebab": "teal",
    "tone": "",
    "rgb": [0, 128, 128],
    "hsl": [180, 100, 25.1],
    "groups": [],
    "aliases": ["earth-yellow"]
}, {
    "bg": "#367588",
    "fg": "#FFFFFF",
    "name": "Teal blue",
    "kebab": "teal-blue",
    "tone": "",
    "rgb": [54, 117, 136],
    "hsl": [193.9, 43.2, 37.3],
    "groups": [],
    "aliases": ["electric-yellow", "carmine", "burlywood", "bright-maroon", "boysenberry", "bondi-blue", "blush", "blue-violet", "bottle-green", "bole", "bright-lavender", "burgundy", "electric-violet", "caribbean-green", "electric-ultramarine"]
}, {
    "bg": "#006D5B",
    "fg": "#FFFFFF",
    "name": "Teal green",
    "kebab": "teal-green",
    "tone": "",
    "rgb": [0, 109, 91],
    "hsl": [170.1, 100, 21.4],
    "groups": [],
    "aliases": ["electric-violet", "carmine", "burlywood", "bright-maroon", "boysenberry", "bondi-blue", "blush", "blue-violet", "bottle-green", "bole", "bright-lavender", "burgundy", "caribbean-green"]
}, {
    "bg": "#E2725B",
    "fg": "#000000",
    "name": "Terra cotta",
    "kebab": "terra-cotta",
    "tone": "",
    "rgb": [226, 114, 91],
    "hsl": [10.2, 69.9, 62.2],
    "groups": [],
    "aliases": ["electric-yellow", "carmine", "burlywood", "bright-maroon", "boysenberry", "bondi-blue", "blush", "blue-violet", "bottle-green", "bole", "bright-lavender", "burgundy"]
}, {
    "bg": "#D8BFD8",
    "fg": "#000000",
    "name": "Thistle",
    "kebab": "thistle",
    "tone": "",
    "rgb": [216, 191, 216],
    "hsl": [300, 24.3, 79.8],
    "groups": [],
    "aliases": ["emerald", "carmine-pink", "burlywood", "bright-maroon", "boysenberry", "bondi-blue", "blush", "blue-violet", "bottle-green", "bole", "bright-lavender", "carmine", "burgundy", "electric-yellow"]
}, {
    "bg": "#DE6FA1",
    "fg": "#000000",
    "name": "Thulian pink",
    "kebab": "thulian-pink",
    "tone": "",
    "rgb": [222, 111, 161],
    "hsl": [333, 62.7, 65.3],
    "groups": [],
    "aliases": ["emerald", "carmine-pink", "burlywood", "bright-maroon", "boysenberry", "bondi-blue", "blush", "blue-violet", "bottle-green", "bole", "bright-lavender", "carmine", "burgundy"]
}, {
    "bg": "#FC89AC",
    "fg": "#000000",
    "name": "Tickle Me Pink",
    "kebab": "tickle-me-pink",
    "tone": "",
    "rgb": [252, 137, 172],
    "hsl": [341.7, 95, 76.3],
    "groups": [],
    "aliases": ["eton-blue", "carmine-pink", "burlywood", "bright-maroon", "boysenberry", "bondi-blue", "blush", "blue-violet", "bottle-green", "bole", "bright-lavender", "emerald", "carmine", "burgundy"]
}, {
    "bg": "#0ABAB5",
    "fg": "#000000",
    "name": "Tiffany Blue",
    "kebab": "tiffany-blue",
    "tone": "",
    "rgb": [10, 186, 181],
    "hsl": [178.3, 89.8, 38.4],
    "groups": [],
    "aliases": ["eton-blue", "carmine-pink", "burlywood", "bright-maroon", "boysenberry", "bondi-blue", "blush", "blue-violet", "bottle-green", "bole", "bright-lavender"]
}, {
    "bg": "#E08D3C",
    "fg": "#000000",
    "name": "Tiger eye",
    "kebab": "tiger-eye",
    "tone": "",
    "rgb": [224, 141, 60],
    "hsl": [29.6, 72.6, 55.7],
    "groups": [],
    "aliases": ["fallow", "carmine-red", "burnt-orange", "bright-maroon", "boysenberry", "bondi-blue", "blush", "blue-violet", "bottle-green", "bole", "burlywood", "bright-lavender", "carmine-pink", "eton-blue"]
}, {
    "bg": "#DBD7D2",
    "fg": "#000000",
    "name": "Timberwolf",
    "kebab": "timberwolf",
    "tone": "",
    "rgb": [219, 215, 210],
    "hsl": [33.3, 11.1, 84.1],
    "groups": [],
    "aliases": ["fallow", "carmine-red", "burnt-orange", "bright-maroon", "boysenberry", "bondi-blue", "blush", "blue-violet", "bottle-green", "bole", "burlywood", "bright-lavender", "carmine-pink"]
}, {
    "bg": "#EEE600",
    "fg": "#000000",
    "name": "Titanium yellow",
    "kebab": "titanium-yellow",
    "tone": "",
    "rgb": [238, 230, 0],
    "hsl": [58, 100, 46.7],
    "groups": [],
    "aliases": ["falu-red", "carmine-red", "burnt-orange", "bright-maroon", "boysenberry", "bondi-blue", "blush", "blue-violet", "bottle-green", "bole", "burlywood", "bright-lavender", "fallow", "carmine-pink"]
}, {
    "bg": "#FF6347",
    "fg": "#000000",
    "name": "Tomato",
    "kebab": "tomato",
    "tone": "",
    "rgb": [255, 99, 71],
    "hsl": [9.1, 100, 63.9],
    "groups": [],
    "aliases": ["falu-red", "carmine-red", "burnt-orange", "bright-maroon", "boysenberry", "bondi-blue", "blush", "blue-violet", "bottle-green", "bole", "burlywood", "bright-lavender"]
}, {
    "bg": "#746CC0",
    "fg": "#FFFFFF",
    "name": "Toolbox",
    "kebab": "toolbox",
    "tone": "",
    "rgb": [116, 108, 192],
    "hsl": [245.7, 40, 58.8],
    "groups": [],
    "aliases": ["famous", "carnation-pink", "burnt-orange", "bright-maroon", "boysenberry", "bondi-blue", "blush", "blue-violet", "bottle-green", "bole", "carmine-red", "burlywood", "bright-lavender", "falu-red"]
}, {
    "bg": "#FFC87C",
    "fg": "#000000",
    "name": "Topaz",
    "kebab": "topaz",
    "tone": "",
    "rgb": [255, 200, 124],
    "hsl": [34.8, 100, 74.3],
    "groups": [],
    "aliases": ["famous", "carnation-pink", "burnt-orange", "bright-maroon", "boysenberry", "bondi-blue", "blush", "blue-violet", "bottle-green", "bole", "carmine-red", "burlywood", "bright-lavender"]
}, {
    "bg": "#FD0E35",
    "fg": "#FFFFFF",
    "name": "Tractor red",
    "kebab": "tractor-red",
    "tone": "",
    "rgb": [253, 14, 53],
    "hsl": [350.2, 98.4, 52.4],
    "groups": [],
    "aliases": ["fandango", "carnation-pink", "burnt-orange", "bright-maroon", "boysenberry", "bondi-blue", "blush", "blue-violet", "bottle-green", "bole", "famous", "carmine-red", "burlywood", "bright-lavender"]
}, {
    "bg": "#808080",
    "fg": "#FFFFFF",
    "name": "Trolley Grey",
    "kebab": "trolley-grey",
    "tone": "",
    "rgb": [128, 128, 128],
    "hsl": [0, 0, 50.2],
    "groups": [],
    "aliases": ["fandango", "carnation-pink", "burnt-orange", "bright-maroon", "boysenberry", "bondi-blue", "blush", "blue-violet", "bottle-green", "bole"]
}, {
    "bg": "#00755E",
    "fg": "#FFFFFF",
    "name": "Tropical rain forest",
    "kebab": "tropical-rain-forest",
    "tone": "",
    "rgb": [0, 117, 94],
    "hsl": [168.2, 100, 22.9],
    "groups": [],
    "aliases": ["fashion-fuchsia", "carnelian", "burnt-sienna", "bright-pink", "boysenberry", "bondi-blue", "blush", "blue-violet", "bright-maroon", "bottle-green", "bole", "burnt-orange", "carnation-pink", "fandango"]
}, {
    "bg": "#0073CF",
    "fg": "#FFFFFF",
    "name": "True Blue",
    "kebab": "true-blue",
    "tone": "",
    "rgb": [0, 115, 207],
    "hsl": [206.7, 100, 40.6],
    "groups": [],
    "aliases": ["fashion-fuchsia", "carnelian", "burnt-sienna", "bright-pink", "boysenberry", "bondi-blue", "blush", "blue-violet", "bright-maroon", "bottle-green", "bole", "burnt-orange", "carnation-pink"]
}, {
    "bg": "#417DC1",
    "fg": "#FFFFFF",
    "name": "Tufts Blue",
    "kebab": "tufts-blue",
    "tone": "",
    "rgb": [65, 125, 193],
    "hsl": [211.9, 50.8, 50.6],
    "groups": [],
    "aliases": ["fawn", "carnelian", "burnt-sienna", "bright-pink", "boysenberry", "bondi-blue", "blush", "blue-violet", "bright-maroon", "bottle-green", "bole", "burnt-orange", "fashion-fuchsia", "carnation-pink"]
}, {
    "bg": "#DEAA88",
    "fg": "#000000",
    "name": "Tumbleweed",
    "kebab": "tumbleweed",
    "tone": "",
    "rgb": [222, 170, 136],
    "hsl": [23.7, 56.6, 70.2],
    "groups": [],
    "aliases": ["fawn", "carnelian", "burnt-sienna", "bright-pink", "boysenberry", "bondi-blue", "blush", "blue-violet", "bright-maroon", "bottle-green", "bole", "burnt-orange"]
}, {
    "bg": "#B57281",
    "fg": "#000000",
    "name": "Turkish rose",
    "kebab": "turkish-rose",
    "tone": "",
    "rgb": [181, 114, 129],
    "hsl": [346.6, 31.2, 57.8],
    "groups": [],
    "aliases": ["feldgrau", "carolina-blue", "burnt-sienna", "bright-pink", "boysenberry", "bondi-blue", "blush", "blue-violet", "bright-maroon", "bottle-green", "bole", "carnelian", "burnt-orange", "fawn"]
}, {
    "bg": "#30D5C8",
    "fg": "#000000",
    "name": "Turquoise",
    "kebab": "turquoise",
    "tone": "",
    "rgb": [48, 213, 200],
    "hsl": [175.3, 66.3, 51.2],
    "groups": [],
    "aliases": ["feldgrau", "carolina-blue", "burnt-sienna", "bright-pink", "boysenberry", "bondi-blue", "blush", "blue-violet", "bright-maroon", "bottle-green", "bole", "carnelian", "burnt-orange"]
}, {
    "bg": "#00FFEF",
    "fg": "#000000",
    "name": "Turquoise blue",
    "kebab": "turquoise-blue",
    "tone": "",
    "rgb": [0, 255, 239],
    "hsl": [176.2, 100, 50],
    "groups": [],
    "aliases": ["fern", "carolina-blue", "burnt-sienna", "bright-pink", "boysenberry", "bondi-blue", "blush", "blue-violet", "bright-maroon", "bottle-green", "bole", "feldgrau", "carnelian", "burnt-orange"]
}, {
    "bg": "#A0D6B4",
    "fg": "#000000",
    "name": "Turquoise green",
    "kebab": "turquoise-green",
    "tone": "",
    "rgb": [160, 214, 180],
    "hsl": [142.2, 39.7, 73.3],
    "groups": [],
    "aliases": ["fern", "carolina-blue", "burnt-sienna", "bright-pink", "boysenberry", "bondi-blue", "blush", "blue-violet", "bright-maroon", "bottle-green", "bole"]
}, {
    "bg": "#66424D",
    "fg": "#FFFFFF",
    "name": "Tuscan red",
    "kebab": "tuscan-red",
    "tone": "",
    "rgb": [102, 66, 77],
    "hsl": [341.7, 21.4, 32.9],
    "groups": [],
    "aliases": ["fern-green", "carrot-orange", "burnt-umber", "bright-pink", "boysenberry", "bondi-blue", "blush", "blue-violet", "burnt-sienna", "bright-maroon", "bottle-green", "bole", "carolina-blue", "fern"]
}, {
    "bg": "#8A496B",
    "fg": "#FFFFFF",
    "name": "Twilight lavender",
    "kebab": "twilight-lavender",
    "tone": "",
    "rgb": [138, 73, 107],
    "hsl": [328.6, 30.8, 41.4],
    "groups": [],
    "aliases": ["fern-green", "carrot-orange", "burnt-umber", "bright-pink", "boysenberry", "bondi-blue", "blush", "blue-violet", "burnt-sienna", "bright-maroon", "bottle-green", "bole", "carolina-blue"]
}, {
    "bg": "#66023C",
    "fg": "#FFFFFF",
    "name": "Tyrian purple",
    "kebab": "tyrian-purple",
    "tone": "",
    "rgb": [102, 2, 60],
    "hsl": [325.2, 96.2, 20.4],
    "groups": [],
    "aliases": ["ferrari-red", "carrot-orange", "burnt-umber", "bright-pink", "boysenberry", "bondi-blue", "blush", "blue-violet", "burnt-sienna", "bright-maroon", "bottle-green", "bole", "fern-green", "carolina-blue"]
}, {
    "bg": "#0033AA",
    "fg": "#FFFFFF",
    "name": "UA blue",
    "kebab": "ua-blue",
    "tone": "",
    "rgb": [0, 51, 170],
    "hsl": [222, 100, 33.3],
    "groups": [],
    "aliases": ["ferrari-red", "carrot-orange", "burnt-umber", "bright-pink", "boysenberry", "bondi-blue", "blush", "blue-violet", "burnt-sienna", "bright-maroon", "bottle-green", "bole"]
}, {
    "bg": "#D9004C",
    "fg": "#FFFFFF",
    "name": "UA red",
    "kebab": "ua-red",
    "tone": "",
    "rgb": [217, 0, 76],
    "hsl": [339, 100, 42.5],
    "groups": [],
    "aliases": ["field-drab", "celadon", "burnt-umber", "bright-pink", "boysenberry", "bondi-blue", "blush", "blue-violet", "carrot-orange", "burnt-sienna", "bright-maroon", "bottle-green", "bole", "ferrari-red"]
}, {
    "bg": "#536895",
    "fg": "#FFFFFF",
    "name": "UCLA Blue",
    "kebab": "ucla-blue",
    "tone": "",
    "rgb": [83, 104, 149],
    "hsl": [220.9, 28.4, 45.5],
    "groups": [],
    "aliases": ["field-drab", "celadon", "burnt-umber", "bright-pink", "boysenberry", "bondi-blue", "blush", "blue-violet", "carrot-orange", "burnt-sienna", "bright-maroon", "bottle-green", "bole"]
}, {
    "bg": "#FFB300",
    "fg": "#000000",
    "name": "UCLA Gold",
    "kebab": "ucla-gold",
    "tone": "",
    "rgb": [255, 179, 0],
    "hsl": [42.1, 100, 50],
    "groups": [],
    "aliases": ["fire-engine-red", "celadon", "burnt-umber", "bright-pink", "boysenberry", "bondi-blue", "blush", "blue-violet", "field-drab", "carrot-orange", "burnt-sienna", "bright-maroon", "bottle-green", "bole"]
}, {
    "bg": "#3CD070",
    "fg": "#000000",
    "name": "UFO Green",
    "kebab": "ufo-green",
    "tone": "",
    "rgb": [60, 208, 112],
    "hsl": [141.1, 61.2, 52.5],
    "groups": [],
    "aliases": ["fire-engine-red", "celadon", "burnt-umber", "bright-pink", "boysenberry", "bondi-blue", "blush", "blue-violet"]
}, {
    "bg": "#014421",
    "fg": "#FFFFFF",
    "name": "UP Forest green",
    "kebab": "up-forest-green",
    "tone": "",
    "rgb": [1, 68, 33],
    "hsl": [148.7, 97.1, 13.5],
    "groups": [],
    "aliases": ["firebrick", "celeste", "byzantine", "bright-turquoise", "brandeis-blue", "bone", "bole", "blush", "blue-violet", "bondi-blue", "boysenberry", "bright-pink", "burnt-umber", "celadon", "fire-engine-red"]
}, {
    "bg": "#7B1113",
    "fg": "#FFFFFF",
    "name": "UP Maroon",
    "kebab": "up-maroon",
    "tone": "",
    "rgb": [123, 17, 19],
    "hsl": [358.9, 75.7, 27.5],
    "groups": [],
    "aliases": ["firebrick", "celeste", "byzantine", "bright-turquoise", "brandeis-blue", "bone", "bole", "blush", "blue-violet", "bondi-blue", "boysenberry", "bright-pink", "burnt-umber", "celadon"]
}, {
    "bg": "#990000",
    "fg": "#FFFFFF",
    "name": "USC Cardinal",
    "kebab": "usc-cardinal",
    "tone": "",
    "rgb": [153, 0, 0],
    "hsl": [0, 100, 30],
    "groups": [],
    "aliases": ["deep-coffee"]
}, {
    "bg": "#FFCC00",
    "fg": "#000000",
    "name": "USC Gold",
    "kebab": "usc-gold",
    "tone": "",
    "rgb": [255, 204, 0],
    "hsl": [48, 100, 50],
    "groups": [],
    "aliases": ["denim"]
}, {
    "bg": "#8878C3",
    "fg": "#000000",
    "name": "Ube",
    "kebab": "ube",
    "tone": "",
    "rgb": [136, 120, 195],
    "hsl": [252.8, 38.5, 61.8],
    "groups": [],
    "aliases": ["flavescent", "celestial-blue", "byzantine", "bright-turquoise", "brandeis-blue", "bone", "bole", "blush", "blue-violet", "bondi-blue", "boysenberry", "bright-pink", "flamingo-pink", "celeste", "burnt-umber", "flame", "firebrick", "celadon"]
}, {
    "bg": "#FF6FFF",
    "fg": "#000000",
    "name": "Ultra pink",
    "kebab": "ultra-pink",
    "tone": "",
    "rgb": [255, 111, 255],
    "hsl": [300, 100, 71.8],
    "groups": [],
    "aliases": ["flame", "celeste", "byzantine", "bright-turquoise", "brandeis-blue", "bone", "bole", "blush", "blue-violet", "bondi-blue", "boysenberry", "bright-pink", "burnt-umber"]
}, {
    "bg": "#120A8F",
    "fg": "#FFFFFF",
    "name": "Ultramarine",
    "kebab": "ultramarine",
    "tone": "",
    "rgb": [18, 10, 143],
    "hsl": [243.6, 86.9, 30],
    "groups": [],
    "aliases": ["flamingo-pink", "celestial-blue", "byzantine", "bright-turquoise", "brandeis-blue", "bone", "bole", "blush", "blue-violet", "bondi-blue", "boysenberry", "bright-pink", "celeste", "burnt-umber"]
}, {
    "bg": "#4166F5",
    "fg": "#FFFFFF",
    "name": "Ultramarine blue",
    "kebab": "ultramarine-blue",
    "tone": "",
    "rgb": [65, 102, 245],
    "hsl": [227.7, 90, 60.8],
    "groups": [],
    "aliases": ["flavescent", "celestial-blue", "byzantine", "bright-turquoise", "brandeis-blue", "bone", "bole", "blush", "blue-violet", "bondi-blue", "boysenberry", "bright-pink"]
}, {
    "bg": "#635147",
    "fg": "#FFFFFF",
    "name": "Umber",
    "kebab": "umber",
    "tone": "",
    "rgb": [99, 81, 71],
    "hsl": [21.4, 16.5, 33.3],
    "groups": [],
    "aliases": ["flax", "cerise", "byzantium", "bright-turquoise", "brandeis-blue", "bone", "bole", "blush", "blue-violet", "bondi-blue", "boysenberry", "byzantine", "bright-pink", "celestial-blue", "flavescent"]
}, {
    "bg": "#5B92E5",
    "fg": "#000000",
    "name": "United Nations blue",
    "kebab": "united-nations-blue",
    "tone": "",
    "rgb": [91, 146, 229],
    "hsl": [216.1, 72.6, 62.7],
    "groups": [],
    "aliases": ["flax", "cerise", "byzantium", "bright-turquoise", "brandeis-blue", "bone", "bole", "blush", "blue-violet", "bondi-blue", "boysenberry", "byzantine", "bright-pink", "celestial-blue"]
}, {
    "bg": "#B78727",
    "fg": "#000000",
    "name": "University of California Gold",
    "kebab": "university-of-california-gold",
    "tone": "",
    "rgb": [183, 135, 39],
    "hsl": [40, 64.9, 43.5],
    "groups": [],
    "aliases": ["floral-white", "cerise", "byzantium", "bright-turquoise", "brandeis-blue", "bone", "bole", "blush", "blue-violet", "bondi-blue", "boysenberry", "byzantine", "bright-pink", "flax", "celestial-blue"]
}, {
    "bg": "#FFFF66",
    "fg": "#000000",
    "name": "Unmellow Yellow",
    "kebab": "unmellow-yellow",
    "tone": "",
    "rgb": [255, 255, 102],
    "hsl": [60, 100, 70],
    "groups": [],
    "aliases": ["floral-white", "cerise", "byzantium", "bright-turquoise", "brandeis-blue", "bone", "bole", "blush", "blue-violet", "bondi-blue", "boysenberry", "byzantine", "bright-pink"]
}, {
    "bg": "#AE2029",
    "fg": "#FFFFFF",
    "name": "Upsdell red",
    "kebab": "upsdell-red",
    "tone": "",
    "rgb": [174, 32, 41],
    "hsl": [356.2, 68.9, 40.4],
    "groups": [],
    "aliases": ["fluorescent-orange"]
}, {
    "bg": "#E1AD21",
    "fg": "#000000",
    "name": "Urobilin",
    "kebab": "urobilin",
    "tone": "",
    "rgb": [225, 173, 33],
    "hsl": [43.8, 76.2, 50.6],
    "groups": [],
    "aliases": ["fluorescent-pink"]
}, {
    "bg": "#D3003F",
    "fg": "#FFFFFF",
    "name": "Utah Crimson",
    "kebab": "utah-crimson",
    "tone": "",
    "rgb": [211, 0, 63],
    "hsl": [342.1, 100, 41.4],
    "groups": [],
    "aliases": ["fluorescent-yellow"]
}, {
    "bg": "#F3E5AB",
    "fg": "#000000",
    "name": "Vanilla",
    "kebab": "vanilla",
    "tone": "",
    "rgb": [243, 229, 171],
    "hsl": [48.3, 75, 81.2],
    "groups": [],
    "aliases": ["folly"]
}, {
    "bg": "#C5B358",
    "fg": "#000000",
    "name": "Vegas gold",
    "kebab": "vegas-gold",
    "tone": "",
    "rgb": [197, 179, 88],
    "hsl": [50.1, 48.4, 55.9],
    "groups": [],
    "aliases": ["forest-green"]
}, {
    "bg": "#C80815",
    "fg": "#FFFFFF",
    "name": "Venetian red",
    "kebab": "venetian-red",
    "tone": "",
    "rgb": [200, 8, 21],
    "hsl": [355.9, 92.3, 40.8],
    "groups": [],
    "aliases": ["french-beige"]
}, {
    "bg": "#43B3AE",
    "fg": "#000000",
    "name": "Verdigris",
    "kebab": "verdigris",
    "tone": "",
    "rgb": [67, 179, 174],
    "hsl": [177.3, 45.5, 48.2],
    "groups": [],
    "aliases": ["french-blue"]
}, {
    "bg": "#E34234",
    "fg": "#FFFFFF",
    "name": "Vermilion",
    "kebab": "vermilion",
    "tone": "",
    "rgb": [227, 66, 52],
    "hsl": [4.8, 75.8, 54.7],
    "groups": [],
    "aliases": ["french-lilac"]
}, {
    "bg": "#A020F0",
    "fg": "#FFFFFF",
    "name": "Veronica",
    "kebab": "veronica",
    "tone": "",
    "rgb": [160, 32, 240],
    "hsl": [276.9, 87.4, 53.3],
    "groups": [],
    "aliases": ["french-rose"]
}, {
    "bg": "#EE82EE",
    "fg": "#000000",
    "name": "Violet",
    "kebab": "violet",
    "tone": "",
    "rgb": [238, 130, 238],
    "hsl": [300, 76.1, 72.2],
    "groups": [],
    "aliases": ["fuchsia"]
}, {
    "bg": "#324AB2",
    "fg": "#FFFFFF",
    "name": "Violet Blue",
    "kebab": "violet-blue",
    "tone": "",
    "rgb": [50, 74, 178],
    "hsl": [228.8, 56.1, 44.7],
    "groups": [],
    "aliases": ["fuchsia-pink"]
}, {
    "bg": "#F75394",
    "fg": "#000000",
    "name": "Violet Red",
    "kebab": "violet-red",
    "tone": "",
    "rgb": [247, 83, 148],
    "hsl": [336.2, 91.1, 64.7],
    "groups": [],
    "aliases": ["fulvous"]
}, {
    "bg": "#40826D",
    "fg": "#FFFFFF",
    "name": "Viridian",
    "kebab": "viridian",
    "tone": "",
    "rgb": [64, 130, 109],
    "hsl": [160.9, 34, 38],
    "groups": [],
    "aliases": ["fuzzy-wuzzy"]
}, {
    "bg": "#922724",
    "fg": "#FFFFFF",
    "name": "Vivid auburn",
    "kebab": "vivid-auburn",
    "tone": "",
    "rgb": [146, 39, 36],
    "hsl": [1.6, 60.4, 35.7],
    "groups": [],
    "aliases": ["gainsboro"]
}, {
    "bg": "#9F1D35",
    "fg": "#FFFFFF",
    "name": "Vivid burgundy",
    "kebab": "vivid-burgundy",
    "tone": "",
    "rgb": [159, 29, 53],
    "hsl": [348.9, 69.1, 36.9],
    "groups": [],
    "aliases": ["gamboge"]
}, {
    "bg": "#DA1D81",
    "fg": "#FFFFFF",
    "name": "Vivid cerise",
    "kebab": "vivid-cerise",
    "tone": "",
    "rgb": [218, 29, 129],
    "hsl": [328.3, 76.5, 48.4],
    "groups": [],
    "aliases": ["ghost-white"]
}, {
    "bg": "#FFA089",
    "fg": "#000000",
    "name": "Vivid tangerine",
    "kebab": "vivid-tangerine",
    "tone": "",
    "rgb": [255, 160, 137],
    "hsl": [11.7, 100, 76.9],
    "groups": [],
    "aliases": ["ginger"]
}, {
    "bg": "#9F00FF",
    "fg": "#FFFFFF",
    "name": "Vivid violet",
    "kebab": "vivid-violet",
    "tone": "",
    "rgb": [159, 0, 255],
    "hsl": [277.4, 100, 50],
    "groups": [],
    "aliases": ["glaucous"]
}, {
    "bg": "#004242",
    "fg": "#FFFFFF",
    "name": "Warm black",
    "kebab": "warm-black",
    "tone": "",
    "rgb": [0, 66, 66],
    "hsl": [180, 100, 12.9],
    "groups": [],
    "aliases": ["glitter"]
}, {
    "bg": "#00FFFF",
    "fg": "#000000",
    "name": "Waterspout",
    "kebab": "waterspout",
    "tone": "",
    "rgb": [0, 255, 255],
    "hsl": [180, 100, 50],
    "groups": [],
    "aliases": ["gold"]
}, {
    "bg": "#645452",
    "fg": "#FFFFFF",
    "name": "Wenge",
    "kebab": "wenge",
    "tone": "",
    "rgb": [100, 84, 82],
    "hsl": [6.7, 9.9, 35.7],
    "groups": [],
    "aliases": ["golden-brown"]
}, {
    "bg": "#F5DEB3",
    "fg": "#000000",
    "name": "Wheat",
    "kebab": "wheat",
    "tone": "",
    "rgb": [245, 222, 179],
    "hsl": [39.1, 76.7, 83.1],
    "groups": [],
    "aliases": ["golden-poppy"]
}, {
    "bg": "#FFFFFF",
    "fg": "#000000",
    "name": "White",
    "kebab": "white",
    "tone": "",
    "rgb": [255, 255, 255],
    "hsl": [0, 0, 100],
    "groups": [],
    "aliases": ["golden-yellow"]
}, {
    "bg": "#F5F5F5",
    "fg": "#000000",
    "name": "White smoke",
    "kebab": "white-smoke",
    "tone": "",
    "rgb": [245, 245, 245],
    "hsl": [0, 0, 96.1],
    "groups": [],
    "aliases": ["goldenrod"]
}, {
    "bg": "#FF43A4",
    "fg": "#000000",
    "name": "Wild Strawberry",
    "kebab": "wild-strawberry",
    "tone": "",
    "rgb": [255, 67, 164],
    "hsl": [329, 100, 63.1],
    "groups": [],
    "aliases": ["granny-smith-apple"]
}, {
    "bg": "#FC6C85",
    "fg": "#000000",
    "name": "Wild Watermelon",
    "kebab": "wild-watermelon",
    "tone": "",
    "rgb": [252, 108, 133],
    "hsl": [349.6, 96, 70.6],
    "groups": [],
    "aliases": ["gray"]
}, {
    "bg": "#A2ADD0",
    "fg": "#000000",
    "name": "Wild blue yonder",
    "kebab": "wild-blue-yonder",
    "tone": "",
    "rgb": [162, 173, 208],
    "hsl": [225.7, 32.9, 72.5],
    "groups": [],
    "aliases": ["gray-asparagus"]
}, {
    "bg": "#722F37",
    "fg": "#FFFFFF",
    "name": "Wine",
    "kebab": "wine",
    "tone": "",
    "rgb": [114, 47, 55],
    "hsl": [352.8, 41.6, 31.6],
    "groups": [],
    "aliases": ["green"]
}, {
    "bg": "#C9A0DC",
    "fg": "#000000",
    "name": "Wisteria",
    "kebab": "wisteria",
    "tone": "",
    "rgb": [201, 160, 220],
    "hsl": [281, 46.2, 74.5],
    "groups": [],
    "aliases": ["green-blue"]
}, {
    "bg": "#738678",
    "fg": "#FFFFFF",
    "name": "Xanadu",
    "kebab": "xanadu",
    "tone": "",
    "rgb": [115, 134, 120],
    "hsl": [135.8, 7.6, 48.8],
    "groups": [],
    "aliases": ["green-yellow"]
}, {
    "bg": "#0F4D92",
    "fg": "#FFFFFF",
    "name": "Yale Blue",
    "kebab": "yale-blue",
    "tone": "",
    "rgb": [15, 77, 146],
    "hsl": [211.6, 81.4, 31.6],
    "groups": [],
    "aliases": ["grullo"]
}, {
    "bg": "#FFFF00",
    "fg": "#000000",
    "name": "Yellow",
    "kebab": "yellow",
    "tone": "",
    "rgb": [255, 255, 0],
    "hsl": [60, 100, 50],
    "groups": [],
    "aliases": ["guppie-green"]
}, {
    "bg": "#FFAE42",
    "fg": "#000000",
    "name": "Yellow Orange",
    "kebab": "yellow-orange",
    "tone": "",
    "rgb": [255, 174, 66],
    "hsl": [34.3, 100, 62.9],
    "groups": [],
    "aliases": ["halay-be"]
}, {
    "bg": "#9ACD32",
    "fg": "#000000",
    "name": "Yellow green",
    "kebab": "yellow-green",
    "tone": "",
    "rgb": [154, 205, 50],
    "hsl": [79.7, 60.8, 50],
    "groups": [],
    "aliases": ["han-blue"]
}, {
    "bg": "#0014A8",
    "fg": "#FFFFFF",
    "name": "Zaffre",
    "kebab": "zaffre",
    "tone": "",
    "rgb": [0, 20, 168],
    "hsl": [232.9, 100, 32.9],
    "groups": [],
    "aliases": ["han-purple"]
}, {
    "bg": "#2C1608",
    "fg": "#FFFFFF",
    "name": "Zinnwaldite brown",
    "kebab": "zinnwaldite-brown",
    "tone": "",
    "rgb": [44, 22, 8],
    "hsl": [23.3, 69.2, 10.2],
    "groups": [],
    "aliases": ["hansa-yellow"]
}]
