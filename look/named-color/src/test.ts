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
    aliases: Array<string>;
    duplicated?: boolean;
}
// region func
const RgbHex = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i;

const _numToHex = (num: number): string => {
    const hex = num.toString(16);
    return hex.length == 1 ? "0" + hex : hex;
}

const rgbToHex = (rgb: Rgb): string => {
    return "#" + rgb.map(num => _numToHex(num)).join('').toUpperCase();
}
const to_kebab = (str: string): string => {
    return str.trim().match(
        /[A-Z]{2,}(?=[A-Z][a-z]+[0-9]*|\b)|[A-Z]?[a-z]+[0-9]*|[A-Z]|[0-9]+/g)
        .map(s => s.toLowerCase())
        .join('-');
}
const hexToRgb = (hex: string): Rgb => {
    var result = RgbHex.exec(hex.toLowerCase());
    return result ? [parseInt(result[1], 16), parseInt(result[2], 16), parseInt(result[3], 16)] : [-1, -1, -1];
}
const rgbToHsl = (rgb: Rgb): Hsl => {
    rgb = rgb.map(item => item/255) as Rgb;
    const [r, g, b] = rgb;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);

    let h = (max + min) / 2;
    let s = h;
    let l = h;

    if (max === min) {
        // Achromatic
        return [0, 0, l];
    }

    const diff = max - min;
    s = l > 0.5 ? diff / (2 - max - min) : diff / (max + min);
    switch (max) {
        case r:
            h = (g - b) / diff + (g < b ? 6 : 0);
            break;
        case g:
            h = (b - r) / diff + 2;
            break;
        case b:
            h = (r - g) / diff + 4;
            break;
    }
    return [Math.round(360 * (h / 6)), Math.round(s * 100), Math.round(l * 100)];
}
const _hueToRgbItem = (p: number, q: number, t: number): number => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
};
const hslToRgb = (hsl: Hsl): Rgb => {
    const [h, s, l] = hsl.map(item => item / 100) as Hsl;

    let r, g, b;

    if (s === 0) {
        return [l, l, l];
    }


    let q =
        l < 0.5
            ? l * (1 + s)
            : l + s - l * s;
    let p = 2 * l - q;

    r = _hueToRgbItem(p, q, h + 1 / 3);
    g = _hueToRgbItem(p, q, h);
    b = _hueToRgbItem(p, q, h - 1 / 3);

    return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}
// endregion func

// region second
const second: Array<Color> = [{"bg":"#F0FFFF","name":"azure","kebab":"azure","tone":"light","rgb":[240,255,255],"hsl":[180,100,97],"groups":["blue","white"],"aliases":[]},{"bg":"#00FFFF","name":"aqua","kebab":"aqua","tone":"light","rgb":[0,255,255],"hsl":[180,100,50],"groups":["blue"],"aliases":["cyan"]},{"bg":"#7DF9FF","name":"electric-blue","kebab":"electric-blue","tone":"light","rgb":[125,249,255],"hsl":[183,100,75],"groups":["blue"],"aliases":[]},{"bg":"#7FFFD4","name":"aquamarine","kebab":"aquamarine","tone":"light","rgb":[127,255,212],"hsl":[160,100,75],"groups":["blue","green"],"aliases":[]},{"bg":"#89CFF0","name":"baby-blue","kebab":"baby-blue","tone":"light","rgb":[137,207,240],"hsl":[199,77,74],"groups":["blue"],"aliases":[]},{"bg":"#87CEEB","name":"sky-blue","kebab":"sky-blue","tone":"light","rgb":[135,206,235],"hsl":[197,71,73],"groups":["blue"],"aliases":[]},{"bg":"#0096FF","name":"bright-blue","kebab":"bright-blue","tone":"dark","rgb":[0,150,255],"hsl":[205,100,50],"groups":["blue"],"aliases":[]},{"bg":"#6495ED","name":"cornflower-blue","kebab":"cornflower-blue","tone":"dark","rgb":[100,149,237],"hsl":[219,79,66],"groups":["blue"],"aliases":[]},{"bg":"#4682B4","name":"steel-blue","kebab":"steel-blue","tone":"dark","rgb":[70,130,180],"hsl":[207,44,49],"groups":["blue"],"aliases":[]},{"bg":"#0000FF","name":"blue","kebab":"blue","tone":"dark","rgb":[0,0,255],"hsl":[240,100,50],"groups":["blue"],"aliases":[]},{"bg":"#1F51FF","name":"neon-blue","kebab":"neon-blue","tone":"dark","rgb":[31,81,255],"hsl":[227,100,56],"groups":["blue"],"aliases":[]},{"bg":"#4169E1","name":"royal-blue","kebab":"royal-blue","tone":"dark","rgb":[65,105,225],"hsl":[225,73,57],"groups":["blue"],"aliases":[]},{"bg":"#0F52BA","name":"sapphire-blue","kebab":"sapphire-blue","tone":"dark","rgb":[15,82,186],"hsl":[216,85,39],"groups":["blue"],"aliases":[]},{"bg":"#0437F2","name":"ultramarine","kebab":"ultramarine","tone":"dark","rgb":[4,55,242],"hsl":[227,97,48],"groups":["blue"],"aliases":[]},{"bg":"#1434A4","name":"egyptian-blue","kebab":"egyptian-blue","tone":"dark","rgb":[20,52,164],"hsl":[227,78,36],"groups":["blue"],"aliases":[]},{"bg":"#0047AB","name":"cobalt-blue","kebab":"cobalt-blue","tone":"dark","rgb":[0,71,171],"hsl":[215,100,34],"groups":["blue"],"aliases":[]},{"bg":"#0818A8","name":"zaffre","kebab":"zaffre","tone":"dark","rgb":[8,24,168],"hsl":[234,91,35],"groups":["blue"],"aliases":[]},{"bg":"#00008B","name":"dark-blue","kebab":"dark-blue","tone":"dark","rgb":[0,0,139],"hsl":[240,100,27],"groups":["blue","black"],"aliases":[]},{"bg":"#191970","name":"midnight-blue","kebab":"midnight-blue","tone":"dark","rgb":[25,25,112],"hsl":[240,64,27],"groups":["blue"],"aliases":[]},{"bg":"#000080","name":"navy-blue","kebab":"navy-blue","tone":"dark","rgb":[0,0,128],"hsl":[240,100,25],"groups":["blue"],"aliases":["navy"]},{"bg":"#3F00FF","name":"indigo","kebab":"indigo","tone":"dark","rgb":[63,0,255],"hsl":[255,100,50],"groups":["purple","blue"],"aliases":[]},{"bg":"#CCCCFF","name":"periwinkle","kebab":"periwinkle","tone":"light","rgb":[204,204,255],"hsl":[240,100,90],"groups":["purple"],"aliases":[]},{"bg":"#7393B3","name":"blue-gray","kebab":"blue-gray","tone":"light","rgb":[115,147,179],"hsl":[210,30,58],"groups":["blue"],"aliases":[]},{"bg":"#6F8FAF","name":"denim","kebab":"denim","tone":"light","rgb":[111,143,175],"hsl":[210,29,56],"groups":["blue"],"aliases":[]},{"bg":"#6082B6","name":"glaucous","kebab":"glaucous","tone":"light","rgb":[96,130,182],"hsl":[216,37,55],"groups":["blue"],"aliases":[]},{"bg":"#B6D0E2","name":"powder-blue","kebab":"powder-blue","tone":"light","rgb":[182,208,226],"hsl":[205,43,80],"groups":["blue"],"aliases":[]},{"bg":"#ADD8E6","name":"light-blue","kebab":"light-blue","tone":"light","rgb":[173,216,230],"hsl":[195,53,79],"groups":["blue"],"aliases":[]},{"bg":"#A7C7E7","name":"pastel-blue","kebab":"pastel-blue","tone":"light","rgb":[167,199,231],"hsl":[210,57,78],"groups":["blue"],"aliases":[]},{"bg":"#DFFF00","name":"chartreuse","kebab":"chartreuse","tone":"light","rgb":[223,255,0],"hsl":[68,100,50],"groups":["yellow","green"],"aliases":[]},{"bg":"#ECFFDC","name":"nyanza","kebab":"nyanza","tone":"light","rgb":[236,255,220],"hsl":[93,100,93],"groups":["white"],"aliases":[]},{"bg":"#C1E1C1","name":"pastel-green","kebab":"pastel-green","tone":"light","rgb":[193,225,193],"hsl":[120,35,82],"groups":["white"],"aliases":[]},{"bg":"#C9CC3F","name":"pear","kebab":"pear","tone":"light","rgb":[201,204,63],"hsl":[61,58,52],"groups":["green"],"aliases":[]},{"bg":"#B4C424","name":"peridot","kebab":"peridot","tone":"light","rgb":[180,196,36],"hsl":[66,69,45],"groups":["yellow"],"aliases":[]},{"bg":"#93C572","name":"pistachio","kebab":"pistachio","tone":"light","rgb":[147,197,114],"hsl":[96,42,61],"groups":["green"],"aliases":[]},{"bg":"#96DED1","name":"robin-egg-blue","kebab":"robin-egg-blue","tone":"light","rgb":[150,222,209],"hsl":[169,52,73],"groups":["blue"],"aliases":[]},{"bg":"#8A9A5B","name":"sage-green","kebab":"sage-green","tone":"dark","rgb":[138,154,91],"hsl":[75,26,48],"groups":["green"],"aliases":["moss-green"]},{"bg":"#2E8B57","name":"sea-green","kebab":"sea-green","tone":"dark","rgb":[46,139,87],"hsl":[146,50,36],"groups":["green"],"aliases":[]},{"bg":"#009E60","name":"shamrock-green","kebab":"shamrock-green","tone":"dark","rgb":[0,158,96],"hsl":[156,100,31],"groups":["green"],"aliases":[]},{"bg":"#00FF7F","name":"spring-green","kebab":"spring-green","tone":"dark","rgb":[0,255,127],"hsl":[150,100,50],"groups":["green"],"aliases":[]},{"bg":"#008080","name":"teal","kebab":"teal","tone":"dark","rgb":[0,128,128],"hsl":[180,100,25],"groups":["blue"],"aliases":[]},{"bg":"#40E0D0","name":"turquoise","kebab":"turquoise","tone":"light","rgb":[64,224,208],"hsl":[174,72,56],"groups":["blue"],"aliases":[]},{"bg":"#40B5AD","name":"verdigris","kebab":"verdigris","tone":"dark","rgb":[64,181,173],"hsl":[176,48,48],"groups":["blue"],"aliases":[]},{"bg":"#40826D","name":"viridian","kebab":"viridian","tone":"dark","rgb":[64,130,109],"hsl":[161,34,38],"groups":["blue"],"aliases":[]},{"bg":"#AAFF00","name":"bright-green","kebab":"bright-green","tone":"light","rgb":[170,255,0],"hsl":[80,100,50],"groups":["green"],"aliases":[]},{"bg":"#7CFC00","name":"grass-green","kebab":"grass-green","tone":"dark","rgb":[124,252,0],"hsl":[90,100,49],"groups":["green"],"aliases":[]},{"bg":"#9FE2BF","name":"seafoam-green","kebab":"seafoam-green","tone":"light","rgb":[159,226,191],"hsl":[149,54,75],"groups":["green"],"aliases":[]},{"bg":"#AFE1AF","name":"celadon","kebab":"celadon","tone":"light","rgb":[175,225,175],"hsl":[120,45,78],"groups":["green"],"aliases":[]},{"bg":"#90EE90","name":"light-green","kebab":"light-green","tone":"light","rgb":[144,238,144],"hsl":[120,73,75],"groups":["green"],"aliases":[]},{"bg":"#98FB98","name":"mint-green","kebab":"mint-green","tone":"light","rgb":[152,251,152],"hsl":[120,93,79],"groups":["green"],"aliases":[]},{"bg":"#0FFF50","name":"neon-green","kebab":"neon-green","tone":"light","rgb":[15,255,80],"hsl":[136,100,53],"groups":["green"],"aliases":[]},{"bg":"#0BDA51","name":"malachite","kebab":"malachite","tone":"dark","rgb":[11,218,81],"hsl":[140,90,45],"groups":["green"],"aliases":[]},{"bg":"#32CD32","name":"lime-green","kebab":"lime-green","tone":"dark","rgb":[50,205,50],"hsl":[120,61,50],"groups":["green"],"aliases":[]},{"bg":"#50C878","name":"emerald-green","kebab":"emerald-green","tone":"dark","rgb":[80,200,120],"hsl":[140,52,55],"groups":["green"],"aliases":[]},{"bg":"#4CBB17","name":"kelly-green","kebab":"kelly-green","tone":"dark","rgb":[76,187,23],"hsl":[101,78,41],"groups":["green"],"aliases":[]},{"bg":"#2AAA8A","name":"jungle-green","kebab":"jungle-green","tone":"dark","rgb":[42,170,138],"hsl":[165,60,42],"groups":["green"],"aliases":[]},{"bg":"#00A36C","name":"jade","kebab":"jade","tone":"dark","rgb":[0,163,108],"hsl":[160,100,32],"groups":["blue"],"aliases":[]},{"bg":"#478778","name":"lincoln-green","kebab":"lincoln-green","tone":"dark","rgb":[71,135,120],"hsl":[166,31,40],"groups":["green"],"aliases":[]},{"bg":"#088F8F","name":"blue-green","kebab":"blue-green","tone":"dark","rgb":[8,143,143],"hsl":[180,89,30],"groups":["blue"],"aliases":[]},{"bg":"#5F9EA0","name":"cadet-blue","kebab":"cadet-blue","tone":"dark","rgb":[95,158,160],"hsl":[182,25,50],"groups":["blue"],"aliases":[]},{"bg":"#228B22","name":"forest-green","kebab":"forest-green","tone":"dark","rgb":[34,139,34],"hsl":[120,61,34],"groups":["green"],"aliases":[]},{"bg":"#008000","name":"green","kebab":"green","tone":"dark","rgb":[0,128,0],"hsl":[120,100,25],"groups":["green"],"aliases":[]},{"bg":"#808000","name":"olive-green","kebab":"olive-green","tone":"dark","rgb":[128,128,0],"hsl":[60,100,25],"groups":["green"],"aliases":[]},{"bg":"#097969","name":"cadmium-green","kebab":"cadmium-green","tone":"dark","rgb":[9,121,105],"hsl":[171,86,25],"groups":["green"],"aliases":[]},{"bg":"#5F8575","name":"eucalyptus","kebab":"eucalyptus","tone":"dark","rgb":[95,133,117],"hsl":[155,17,45],"groups":["green"],"aliases":[]},{"bg":"#4F7942","name":"fern-green","kebab":"fern-green","tone":"dark","rgb":[79,121,66],"hsl":[106,29,37],"groups":["green"],"aliases":[]},{"bg":"#355E3B","name":"hunter-green","kebab":"hunter-green","tone":"dark","rgb":[53,94,59],"hsl":[129,28,29],"groups":["green"],"aliases":[]},{"bg":"#454B1B","name":"army-green","kebab":"army-green","tone":"dark","rgb":[69,75,27],"hsl":[68,47,20],"groups":["green"],"aliases":[]},{"bg":"#023020","name":"dark-green","kebab":"dark-green","tone":"dark","rgb":[2,48,32],"hsl":[159,92,10],"groups":["green"],"aliases":[]},{"bg":"#EADDCA","name":"almond","kebab":"almond","tone":"light","rgb":[234,221,202],"hsl":[36,43,85],"groups":["white"],"aliases":[]},{"bg":"#E1C16E","name":"brass","kebab":"brass","tone":"light","rgb":[225,193,110],"hsl":[43,66,66],"groups":["white"],"aliases":[]},{"bg":"#F0E68C","name":"khaki","kebab":"khaki","tone":"light","rgb":[240,230,140],"hsl":[54,77,75],"groups":["yellow"],"aliases":[]},{"bg":"#CD7F32","name":"bronze","kebab":"bronze","tone":"dark","rgb":[205,127,50],"hsl":[30,61,50],"groups":["orange"],"aliases":[]},{"bg":"#DAA06D","name":"buff","kebab":"buff","tone":"light","rgb":[218,160,109],"hsl":[28,60,64],"groups":["orange"],"aliases":[]},{"bg":"#C19A6B","name":"camel","kebab":"camel","tone":"light","rgb":[193,154,107],"hsl":[33,41,59],"groups":["orange"],"aliases":["fallow"]},{"bg":"#D27D2D","name":"cinnamon","kebab":"cinnamon","tone":"dark","rgb":[210,125,45],"hsl":[29,65,50],"groups":["orange"],"aliases":[]},{"bg":"#B87333","name":"copper","kebab":"copper","tone":"dark","rgb":[184,115,51],"hsl":[29,57,46],"groups":["orange"],"aliases":[]},{"bg":"#E5AA70","name":"fawn","kebab":"fawn","tone":"light","rgb":[229,170,112],"hsl":[30,69,67],"groups":["orange"],"aliases":[]},{"bg":"#F5DEB3","name":"wheat","kebab":"wheat","tone":"light","rgb":[245,222,179],"hsl":[39,77,83],"groups":["orange"],"aliases":[]},{"bg":"#D2B48C","name":"tan","kebab":"tan","tone":"light","rgb":[210,180,140],"hsl":[34,44,69],"groups":["orange"],"aliases":[]},{"bg":"#F2D2BD","name":"nude","kebab":"nude","tone":"light","rgb":[242,210,189],"hsl":[24,67,85],"groups":["orange"],"aliases":["bisque"]},{"bg":"#A52A2A","name":"brown","kebab":"brown","tone":"dark","rgb":[165,42,42],"hsl":[0,59,41],"groups":["red"],"aliases":["red-brown"]},{"bg":"#800020","name":"burgundy","kebab":"burgundy","tone":"dark","rgb":[128,0,32],"hsl":[345,100,25],"groups":["red"],"aliases":[]},{"bg":"#6E260E","name":"burnt-umber","kebab":"burnt-umber","tone":"dark","rgb":[110,38,14],"hsl":[15,77,24],"groups":["black"],"aliases":[]},{"bg":"#954535","name":"chestnut","kebab":"chestnut","tone":"dark","rgb":[149,69,53],"hsl":[10,48,40],"groups":["black"],"aliases":[]},{"bg":"#7B3F00","name":"chocolate","kebab":"chocolate","tone":"dark","rgb":[123,63,0],"hsl":[31,100,24],"groups":["black"],"aliases":[]},{"bg":"#6F4E37","name":"coffee","kebab":"coffee","tone":"dark","rgb":[111,78,55],"hsl":[25,34,33],"groups":["black"],"aliases":[]},{"bg":"#834333","name":"cognac","kebab":"cognac","tone":"dark","rgb":[131,67,51],"hsl":[12,44,36],"groups":["black"],"aliases":[]},{"bg":"#814141","name":"cordovan","kebab":"cordovan","tone":"dark","rgb":[129,65,65],"hsl":[0,33,38],"groups":["black"],"aliases":[]},{"bg":"#5C4033","name":"dark-brown","kebab":"dark-brown","tone":"dark","rgb":[92,64,51],"hsl":[19,29,28],"groups":["black"],"aliases":[]},{"bg":"#8B0000","name":"dark-red","kebab":"dark-red","tone":"dark","rgb":[139,0,0],"hsl":[0,100,27],"groups":["red"],"aliases":[]},{"bg":"#8B4000","name":"dark-orange","kebab":"dark-orange","tone":"dark","rgb":[139,64,0],"hsl":[28,100,27],"groups":["black"],"aliases":[]},{"bg":"#9A2A2A","name":"garnet","kebab":"garnet","tone":"dark","rgb":[154,42,42],"hsl":[0,57,38],"groups":["red"],"aliases":[]},{"bg":"#C04000","name":"mahogany","kebab":"mahogany","tone":"dark","rgb":[192,64,0],"hsl":[20,100,38],"groups":["black"],"aliases":[]},{"bg":"#800000","name":"maroon","kebab":"maroon","tone":"dark","rgb":[128,0,0],"hsl":[0,100,25],"groups":["red"],"aliases":[]},{"bg":"#967969","name":"mocha","kebab":"mocha","tone":"dark","rgb":[150,121,105],"hsl":[21,18,50],"groups":["black"],"aliases":[]},{"bg":"#988558","name":"dark-tan","kebab":"dark-tan","tone":"dark","rgb":[152,133,88],"hsl":[42,27,47],"groups":["black"],"aliases":[]},{"bg":"#C2B280","name":"ecru","kebab":"ecru","tone":"light","rgb":[194,178,128],"hsl":[45,35,63],"groups":["orange"],"aliases":["sand"]},{"bg":"#966919","name":"golden-brown","kebab":"golden-brown","tone":"dark","rgb":[150,105,25],"hsl":[38,71,34],"groups":["black"],"aliases":[]},{"bg":"#C4A484","name":"light-brown","kebab":"light-brown","tone":"light","rgb":[196,164,132],"hsl":[30,35,64],"groups":["orange"],"aliases":[]},{"bg":"#4A0404","name":"oxblood","kebab":"oxblood","tone":"dark","rgb":[74,4,4],"hsl":[0,90,15],"groups":["red"],"aliases":[]},{"bg":"#A95C68","name":"puce","kebab":"puce","tone":"dark","rgb":[169,92,104],"hsl":[351,31,51],"groups":["red"],"aliases":[]},{"bg":"#913831","name":"red-ochre","kebab":"red-ochre","tone":"dark","rgb":[145,56,49],"hsl":[4,49,38],"groups":["red"],"aliases":[]},{"bg":"#80461B","name":"russet","kebab":"russet","tone":"dark","rgb":[128,70,27],"hsl":[26,65,30],"groups":["black"],"aliases":[]},{"bg":"#8B4513","name":"saddle-brown","kebab":"saddle-brown","tone":"dark","rgb":[139,69,19],"hsl":[25,76,31],"groups":["black"],"aliases":[]},{"bg":"#A0522D","name":"sienna","kebab":"sienna","tone":"dark","rgb":[160,82,45],"hsl":[19,56,40],"groups":["black"],"aliases":[]},{"bg":"#483C32","name":"taupe","kebab":"taupe","tone":"dark","rgb":[72,60,50],"hsl":[27,18,24],"groups":["black"],"aliases":[]},{"bg":"#7C3030","name":"tuscan-red","kebab":"tuscan-red","tone":"dark","rgb":[124,48,48],"hsl":[0,44,34],"groups":["red"],"aliases":[]},{"bg":"#722F37","name":"wine","kebab":"wine","tone":"dark","rgb":[114,47,55],"hsl":[353,42,32],"groups":["red"],"aliases":[]},{"bg":"#B2BEB5","name":"ash-gray","kebab":"ash-gray","tone":"light","rgb":[178,190,181],"hsl":[135,8,72],"groups":["white"],"aliases":[]},{"bg":"#36454F","name":"charcoal","kebab":"charcoal","tone":"dark","rgb":[54,69,79],"hsl":[204,19,26],"groups":["white"],"aliases":[]},{"bg":"#CC7722","name":"ochre","kebab":"ochre","tone":"dark","rgb":[204,119,34],"hsl":[30,71,47],"groups":["orange"],"aliases":[]},{"bg":"#A9A9A9","name":"dark-gray","kebab":"dark-gray","tone":"light","rgb":[169,169,169],"hsl":[0,0,0.6627450980392157],"groups":["white"],"aliases":[]},{"bg":"#808080","name":"gray","kebab":"gray","tone":"dark","rgb":[128,128,128],"hsl":[0,0,0.5019607843137255],"groups":["white"],"aliases":[]},{"bg":"#818589","name":"gunmetal-gray","kebab":"gunmetal-gray","tone":"dark","rgb":[129,133,137],"hsl":[210,3,52],"groups":["white"],"aliases":[]},{"bg":"#D3D3D3","name":"light-gray","kebab":"light-gray","tone":"light","rgb":[211,211,211],"hsl":[0,0,0.8274509803921568],"groups":["white"],"aliases":[]},{"bg":"#899499","name":"pewter","kebab":"pewter","tone":"dark","rgb":[137,148,153],"hsl":[199,7,57],"groups":["white"],"aliases":[]},{"bg":"#E5E4E2","name":"platinum","kebab":"platinum","tone":"light","rgb":[229,228,226],"hsl":[40,5,89],"groups":["white"],"aliases":[]},{"bg":"#C0C0C0","name":"silver","kebab":"silver","tone":"light","rgb":[192,192,192],"hsl":[0,0,0.7529411764705882],"groups":["white"],"aliases":[]},{"bg":"#708090","name":"slate-gray","kebab":"slate-gray","tone":"dark","rgb":[112,128,144],"hsl":[210,13,50],"groups":["white"],"aliases":[]},{"bg":"#848884","name":"smoke","kebab":"smoke","tone":"dark","rgb":[132,136,132],"hsl":[120,2,53],"groups":["white"],"aliases":[]},{"bg":"#71797E","name":"steel-gray","kebab":"steel-gray","tone":"dark","rgb":[113,121,126],"hsl":[203,5,47],"groups":["white"],"aliases":[]},{"bg":"#E4D00A","name":"citrine","kebab":"citrine","tone":"light","rgb":[228,208,10],"hsl":[54,92,47],"groups":["yellow"],"aliases":[]},{"bg":"#C4B454","name":"vegas-gold","kebab":"vegas-gold","tone":"light","rgb":[196,180,84],"hsl":[51,49,55],"groups":["yellow"],"aliases":[]},{"bg":"#FBCEB1","name":"apricot","kebab":"apricot","tone":"light","rgb":[251,206,177],"hsl":[24,90,84],"groups":["orange"],"aliases":[]},{"bg":"#FAD5A5","name":"desert","kebab":"desert","tone":"light","rgb":[250,213,165],"hsl":[34,89,81],"groups":["orange"],"aliases":[]},{"bg":"#FFBF00","name":"amber","kebab":"amber","tone":"light","rgb":[255,191,0],"hsl":[45,100,50],"groups":["yellow"],"aliases":[]},{"bg":"#FFAC1C","name":"bright-orange","kebab":"bright-orange","tone":"light","rgb":[255,172,28],"hsl":[38,100,55],"groups":["orange"],"aliases":[]},{"bg":"#FFC000","name":"golden-yellow","kebab":"golden-yellow","tone":"light","rgb":[255,192,0],"hsl":[45,100,50],"groups":["yellow"],"aliases":[]},{"bg":"#E49B0F","name":"gamboge","kebab":"gamboge","tone":"light","rgb":[228,155,15],"hsl":[39,88,48],"groups":["orange"],"aliases":[]},{"bg":"#DAA520","name":"goldenrod","kebab":"goldenrod","tone":"light","rgb":[218,165,32],"hsl":[43,74,49],"groups":["yellow"],"aliases":[]},{"bg":"#E3963E","name":"butterscotch","kebab":"butterscotch","tone":"light","rgb":[227,150,62],"hsl":[32,75,57],"groups":["orange"],"aliases":[]},{"bg":"#F28C28","name":"cadmium-orange","kebab":"cadmium-orange","tone":"light","rgb":[242,140,40],"hsl":[30,89,55],"groups":["orange"],"aliases":[]},{"bg":"#FF7F50","name":"coral","kebab":"coral","tone":"light","rgb":[255,127,80],"hsl":[16,100,66],"groups":["orange"],"aliases":[]},{"bg":"#F88379","name":"coral-pink","kebab":"coral-pink","tone":"light","rgb":[248,131,121],"hsl":[5,90,72],"groups":["orange"],"aliases":[]},{"bg":"#CC5500","name":"burnt-orange","kebab":"burnt-orange","tone":"dark","rgb":[204,85,0],"hsl":[25,100,40],"groups":["orange"],"aliases":[]},{"bg":"#FFF5EE","name":"seashell","kebab":"seashell","tone":"light","rgb":[255,245,238],"hsl":[25,100,97],"groups":["white"],"aliases":[]},{"bg":"#FFD580","name":"light-orange","kebab":"light-orange","tone":"light","rgb":[255,213,128],"hsl":[40,100,75],"groups":["orange"],"aliases":[]},{"bg":"#FFDEAD","name":"navajo-white","kebab":"navajo-white","tone":"light","rgb":[255,222,173],"hsl":[36,100,84],"groups":["orange"],"aliases":[]},{"bg":"#FAC898","name":"pastel-orange","kebab":"pastel-orange","tone":"light","rgb":[250,200,152],"hsl":[29,91,79],"groups":["orange"],"aliases":[]},{"bg":"#FFE5B4","name":"peach","kebab":"peach","tone":"light","rgb":[255,229,180],"hsl":[39,100,85],"groups":["orange"],"aliases":[]},{"bg":"#FFA500","name":"orange","kebab":"orange","tone":"dark","rgb":[255,165,0],"hsl":[39,100,50],"groups":["orange"],"aliases":[]},{"bg":"#FFAA33","name":"yellow-orange","kebab":"yellow-orange","tone":"light","rgb":[255,170,51],"hsl":[35,100,60],"groups":["orange"],"aliases":[]},{"bg":"#FF5F1F","name":"neon-orange","kebab":"neon-orange","tone":"dark","rgb":[255,95,31],"hsl":[17,100,56],"groups":["orange"],"aliases":[]},{"bg":"#EC5800","name":"persimmon","kebab":"persimmon","tone":"dark","rgb":[236,88,0],"hsl":[22,100,46],"groups":["orange"],"aliases":[]},{"bg":"#F89880","name":"pink-orange","kebab":"pink-orange","tone":"dark","rgb":[248,152,128],"hsl":[12,90,74],"groups":["orange"],"aliases":[]},{"bg":"#E35335","name":"poppy","kebab":"poppy","tone":"dark","rgb":[227,83,53],"hsl":[10,76,55],"groups":["orange"],"aliases":[]},{"bg":"#FF7518","name":"pumpkin-orange","kebab":"pumpkin-orange","tone":"dark","rgb":[255,117,24],"hsl":[24,100,55],"groups":["orange"],"aliases":[]},{"bg":"#FF4433","name":"red-orange","kebab":"red-orange","tone":"dark","rgb":[255,68,51],"hsl":[5,100,60],"groups":["orange"],"aliases":[]},{"bg":"#FF5F15","name":"safety-orange","kebab":"safety-orange","tone":"dark","rgb":[255,95,21],"hsl":[19,100,54],"groups":["orange"],"aliases":[]},{"bg":"#FA8072","name":"salmon","kebab":"salmon","tone":"light","rgb":[250,128,114],"hsl":[6,93,71],"groups":["orange"],"aliases":[]},{"bg":"#FA5F55","name":"sunset-orange","kebab":"sunset-orange","tone":"dark","rgb":[250,95,85],"hsl":[4,94,66],"groups":["orange"],"aliases":[]},{"bg":"#F08000","name":"tangerine","kebab":"tangerine","tone":"dark","rgb":[240,128,0],"hsl":[32,100,47],"groups":["orange"],"aliases":[]},{"bg":"#E3735E","name":"terra-cotta","kebab":"terra-cotta","tone":"dark","rgb":[227,115,94],"hsl":[9,70,63],"groups":["orange"],"aliases":[]},{"bg":"#DE3163","name":"cerise","kebab":"cerise","tone":"dark","rgb":[222,49,99],"hsl":[343,72,53],"groups":["purple"],"aliases":[]},{"bg":"#DC143C","name":"crimson","kebab":"crimson","tone":"dark","rgb":[220,20,60],"hsl":[348,83,47],"groups":["red"],"aliases":[]},{"bg":"#E30B5C","name":"raspberry","kebab":"raspberry","tone":"dark","rgb":[227,11,92],"hsl":[338,91,47],"groups":["purple"],"aliases":[]},{"bg":"#F33A6A","name":"rose","kebab":"rose","tone":"dark","rgb":[243,58,106],"hsl":[344,89,59],"groups":["purple"],"aliases":[]},{"bg":"#AA336A","name":"dark-pink","kebab":"dark-pink","tone":"dark","rgb":[170,51,106],"hsl":[332,54,43],"groups":["purple"],"aliases":[]},{"bg":"#9F2B68","name":"amaranth","kebab":"amaranth","tone":"dark","rgb":[159,43,104],"hsl":[328,57,40],"groups":["purple"],"aliases":[]},{"bg":"#811331","name":"claret","kebab":"claret","tone":"dark","rgb":[129,19,49],"hsl":[344,74,29],"groups":["purple"],"aliases":[]},{"bg":"#770737","name":"mulberry","kebab":"mulberry","tone":"dark","rgb":[119,7,55],"hsl":[334,89,25],"groups":["purple"],"aliases":[]},{"bg":"#673147","name":"plum","kebab":"plum","tone":"dark","rgb":[103,49,71],"hsl":[336,36,30],"groups":["purple"],"aliases":[]},{"bg":"#800080","name":"purple","kebab":"purple","tone":"dark","rgb":[128,0,128],"hsl":[300,100,25],"groups":["purple"],"aliases":[]},{"bg":"#953553","name":"red-purple","kebab":"red-purple","tone":"dark","rgb":[149,53,83],"hsl":[341,48,40],"groups":["purple"],"aliases":[]},{"bg":"#C9A9A6","name":"dusty-rose","kebab":"dusty-rose","tone":"light","rgb":[201,169,166],"hsl":[5,24,72],"groups":["purple"],"aliases":[]},{"bg":"#FFB6C1","name":"light-pink","kebab":"light-pink","tone":"light","rgb":[255,182,193],"hsl":[351,100,86],"groups":["pink"],"aliases":[]},{"bg":"#F3CFC6","name":"millennial-pink","kebab":"millennial-pink","tone":"light","rgb":[243,207,198],"hsl":[12,65,86],"groups":["pink"],"aliases":[]},{"bg":"#F8C8DC","name":"pastel-pink","kebab":"pastel-pink","tone":"light","rgb":[248,200,220],"hsl":[335,77,88],"groups":["pink"],"aliases":[]},{"bg":"#FFC0CB","name":"pink","kebab":"pink","tone":"light","rgb":[255,192,203],"hsl":[350,100,88],"groups":["pink"],"aliases":[]},{"bg":"#FAA0A0","name":"pastel-red","kebab":"pastel-red","tone":"light","rgb":[250,160,160],"hsl":[0,90,80],"groups":["pink"],"aliases":[]},{"bg":"#FF69B4","name":"hot-pink","kebab":"hot-pink","tone":"light","rgb":[255,105,180],"hsl":[330,100,71],"groups":["purple"],"aliases":[]},{"bg":"#FF00FF","name":"fuchsia","kebab":"fuchsia","tone":"dark","rgb":[255,0,255],"hsl":[300,100,50],"groups":["purple"],"aliases":[]},{"bg":"#FF10F0","name":"neon-pink","kebab":"neon-pink","tone":"dark","rgb":[255,16,240],"hsl":[304,100,53],"groups":["purple"],"aliases":[]},{"bg":"#E0BFB8","name":"rose-gold","kebab":"rose-gold","tone":"light","rgb":[224,191,184],"hsl":[11,39,80],"groups":["pink"],"aliases":[]},{"bg":"#C21E56","name":"rose-red","kebab":"rose-red","tone":"dark","rgb":[194,30,86],"hsl":[340,73,44],"groups":["purple"],"aliases":[]},{"bg":"#E0115F","name":"ruby-red","kebab":"ruby-red","tone":"dark","rgb":[224,17,95],"hsl":[337,86,47],"groups":["purple"],"aliases":[]},{"bg":"#E37383","name":"watermelon-pink","kebab":"watermelon-pink","tone":"light","rgb":[227,115,131],"hsl":[351,67,67],"groups":["red"],"aliases":[]},{"bg":"#BF40BF","name":"bright-purple","kebab":"bright-purple","tone":"dark","rgb":[191,64,191],"hsl":[300,50,50],"groups":["purple"],"aliases":[]},{"bg":"#5D3FD3","name":"iris","kebab":"iris","tone":"dark","rgb":[93,63,211],"hsl":[252,63,54],"groups":["purple"],"aliases":[]},{"bg":"#7F00FF","name":"violet","kebab":"violet","tone":"dark","rgb":[127,0,255],"hsl":[270,100,50],"groups":["purple"],"aliases":[]},{"bg":"#D8BFD8","name":"thistle","kebab":"thistle","tone":"light","rgb":[216,191,216],"hsl":[300,24,80],"groups":["purple"],"aliases":[]},{"bg":"#E6E6FA","name":"lavender","kebab":"lavender","tone":"light","rgb":[230,230,250],"hsl":[240,67,94],"groups":["purple"],"aliases":[]},{"bg":"#CBC3E3","name":"light-purple","kebab":"light-purple","tone":"light","rgb":[203,195,227],"hsl":[255,36,83],"groups":["purple"],"aliases":[]},{"bg":"#CF9FFF","name":"light-violet","kebab":"light-violet","tone":"light","rgb":[207,159,255],"hsl":[270,100,81],"groups":["purple"],"aliases":[]},{"bg":"#AA98A9","name":"lilac","kebab":"lilac","tone":"light","rgb":[170,152,169],"hsl":[303,10,63],"groups":["purple"],"aliases":[]},{"bg":"#E0B0FF","name":"mauve","kebab":"mauve","tone":"light","rgb":[224,176,255],"hsl":[276,100,85],"groups":["purple"],"aliases":[]},{"bg":"#DA70D6","name":"orchid","kebab":"orchid","tone":"dark","rgb":[218,112,214],"hsl":[302,59,65],"groups":["purple"],"aliases":[]},{"bg":"#C3B1E1","name":"pastel-purple","kebab":"pastel-purple","tone":"light","rgb":[195,177,225],"hsl":[263,44,79],"groups":["purple"],"aliases":[]},{"bg":"#BDB5D5","name":"wisteria","kebab":"wisteria","tone":"light","rgb":[189,181,213],"hsl":[255,28,77],"groups":["purple"],"aliases":[]},{"bg":"#702963","name":"byzantium","kebab":"byzantium","tone":"dark","rgb":[112,41,99],"hsl":[311,46,30],"groups":["purple"],"aliases":[]},{"bg":"#301934","name":"dark-purple","kebab":"dark-purple","tone":"dark","rgb":[48,25,52],"hsl":[291,35,15],"groups":["purple"],"aliases":[]},{"bg":"#483248","name":"eggplant","kebab":"eggplant","tone":"dark","rgb":[72,50,72],"hsl":[300,18,24],"groups":["purple"],"aliases":[]},{"bg":"#915F6D","name":"mauve-taupe","kebab":"mauve-taupe","tone":"dark","rgb":[145,95,109],"hsl":[343,21,47],"groups":["red"],"aliases":[]},{"bg":"#51414F","name":"quartz","kebab":"quartz","tone":"dark","rgb":[81,65,79],"hsl":[308,11,29],"groups":["purple"],"aliases":[]},{"bg":"#630330","name":"tyrian-purple","kebab":"tyrian-purple","tone":"dark","rgb":[99,3,48],"hsl":[332,94,20],"groups":["purple"],"aliases":[]},{"bg":"#FF3131","name":"neon-red","kebab":"neon-red","tone":"dark","rgb":[255,49,49],"hsl":[0,100,60],"groups":["red"],"aliases":[]},{"bg":"#FF0000","name":"red","kebab":"red","tone":"dark","rgb":[255,0,0],"hsl":[0,100,50],"groups":["red"],"aliases":[]},{"bg":"#FF2400","name":"scarlet","kebab":"scarlet","tone":"dark","rgb":[255,36,0],"hsl":[8,100,50],"groups":["red"],"aliases":[]},{"bg":"#EE4B2B","name":"bright-red","kebab":"bright-red","tone":"dark","rgb":[238,75,43],"hsl":[10,85,55],"groups":["red"],"aliases":[]},{"bg":"#E97451","name":"burnt-sienna","kebab":"burnt-sienna","tone":"light","rgb":[233,116,81],"hsl":[14,78,62],"groups":["orange"],"aliases":[]},{"bg":"#D22B2B","name":"cadmium-red","kebab":"cadmium-red","tone":"dark","rgb":[210,43,43],"hsl":[0,66,50],"groups":["red"],"aliases":[]},{"bg":"#C41E3A","name":"cardinal-red","kebab":"cardinal-red","tone":"dark","rgb":[196,30,58],"hsl":[350,73,44],"groups":["red"],"aliases":[]},{"bg":"#D70040","name":"carmine","kebab":"carmine","tone":"dark","rgb":[215,0,64],"hsl":[342,100,42],"groups":["red"],"aliases":[]},{"bg":"#D2042D","name":"cherry","kebab":"cherry","tone":"dark","rgb":[210,4,45],"hsl":[348,96,42],"groups":["red"],"aliases":[]},{"bg":"#E34234","name":"vermillion","kebab":"vermillion","tone":"dark","rgb":[227,66,52],"hsl":[5,76,55],"groups":["red"],"aliases":[]},{"bg":"#880808","name":"blood-red","kebab":"blood-red","tone":"dark","rgb":[136,8,8],"hsl":[0,89,28],"groups":["red"],"aliases":[]},{"bg":"#AA4A44","name":"brick-red","kebab":"brick-red","tone":"dark","rgb":[170,74,68],"hsl":[4,43,47],"groups":["red"],"aliases":[]},{"bg":"#7B1818","name":"falu-red","kebab":"falu-red","tone":"dark","rgb":[123,24,24],"hsl":[0,67,29],"groups":["red"],"aliases":[]},{"bg":"#986868","name":"marsala","kebab":"marsala","tone":"dark","rgb":[152,104,104],"hsl":[0,19,50],"groups":["red"],"aliases":[]},{"bg":"#A42A04","name":"venetian-red","kebab":"venetian-red","tone":"dark","rgb":[164,42,4],"hsl":[14,95,33],"groups":["red"],"aliases":[]},{"bg":"#EDEADE","name":"alabaster","kebab":"alabaster","tone":"light","rgb":[237,234,222],"hsl":[48,29,90],"groups":["white"],"aliases":[]},{"bg":"#F5F5DC","name":"beige","kebab":"beige","tone":"light","rgb":[245,245,220],"hsl":[60,56,91],"groups":["white"],"aliases":[]},{"bg":"#F9F6EE","name":"bone-white","kebab":"bone-white","tone":"light","rgb":[249,246,238],"hsl":[44,48,95],"groups":["white"],"aliases":[]},{"bg":"#FFF8DC","name":"cornsilk","kebab":"cornsilk","tone":"light","rgb":[255,248,220],"hsl":[48,100,93],"groups":["white"],"aliases":[]},{"bg":"#FFFDD0","name":"cream","kebab":"cream","tone":"light","rgb":[255,253,208],"hsl":[57,100,91],"groups":["white"],"aliases":[]},{"bg":"#F0EAD6","name":"eggshell","kebab":"eggshell","tone":"light","rgb":[240,234,214],"hsl":[46,46,89],"groups":["white"],"aliases":[]},{"bg":"#FFFFF0","name":"ivory","kebab":"ivory","tone":"light","rgb":[255,255,240],"hsl":[60,100,97],"groups":["white"],"aliases":[]},{"bg":"#E9DCC9","name":"linen","kebab":"linen","tone":"light","rgb":[233,220,201],"hsl":[36,42,85],"groups":["white"],"aliases":[]},{"bg":"#FAF9F6","name":"off-white","kebab":"off-white","tone":"light","rgb":[250,249,246],"hsl":[45,29,97],"groups":["white"],"aliases":[]},{"bg":"#FCF5E5","name":"parchment","kebab":"parchment","tone":"light","rgb":[252,245,229],"hsl":[42,79,94],"groups":["white"],"aliases":[]},{"bg":"#E2DFD2","name":"pearl","kebab":"pearl","tone":"light","rgb":[226,223,210],"hsl":[49,22,85],"groups":["white"],"aliases":[]},{"bg":"#F3E5AB","name":"vanilla","kebab":"vanilla","tone":"light","rgb":[243,229,171],"hsl":[48,75,81],"groups":["white"],"aliases":[]},{"bg":"#FFFF8F","name":"canary-yellow","kebab":"canary-yellow","tone":"light","rgb":[255,255,143],"hsl":[60,100,78],"groups":["yellow"],"aliases":[]},{"bg":"#FFFAA0","name":"pastel-yellow","kebab":"pastel-yellow","tone":"light","rgb":[255,250,160],"hsl":[57,100,81],"groups":["yellow"],"aliases":[]},{"bg":"#FCF55F","name":"icterine","kebab":"icterine","tone":"light","rgb":[252,245,95],"hsl":[57,96,68],"groups":["yellow"],"aliases":[]},{"bg":"#FAFA33","name":"lemon-yellow","kebab":"lemon-yellow","tone":"light","rgb":[250,250,51],"hsl":[60,95,59],"groups":["yellow"],"aliases":[]},{"bg":"#FFFF00","name":"yellow","kebab":"yellow","tone":"light","rgb":[255,255,0],"hsl":[60,100,50],"groups":["yellow"],"aliases":[]},{"bg":"#FBEC5D","name":"maize","kebab":"maize","tone":"light","rgb":[251,236,93],"hsl":[54,95,67],"groups":["yellow"],"aliases":[]},{"bg":"#FFEA00","name":"bright-yellow","kebab":"bright-yellow","tone":"light","rgb":[255,234,0],"hsl":[55,100,50],"groups":["yellow"],"aliases":[]},{"bg":"#FDDA0D","name":"cadmium-yellow","kebab":"cadmium-yellow","tone":"light","rgb":[253,218,13],"hsl":[51,98,52],"groups":["yellow"],"aliases":[]},{"bg":"#FFD700","name":"gold","kebab":"gold","tone":"light","rgb":[255,215,0],"hsl":[51,100,50],"groups":["yellow"],"aliases":[]},{"bg":"#FFDB58","name":"mustard-yellow","kebab":"mustard-yellow","tone":"light","rgb":[255,219,88],"hsl":[47,100,67],"groups":["yellow"],"aliases":[]},{"bg":"#EEDC82","name":"flax","kebab":"flax","tone":"light","rgb":[238,220,130],"hsl":[50,76,72],"groups":["yellow"],"aliases":[]},{"bg":"#F4BB44","name":"mango","kebab":"mango","tone":"light","rgb":[244,187,68],"hsl":[41,89,61],"groups":["yellow"],"aliases":[]},{"bg":"#FADA5E","name":"naples-yellow","kebab":"naples-yellow","tone":"light","rgb":[250,218,94],"hsl":[48,94,67],"groups":["yellow"],"aliases":[]},{"bg":"#F4C430","name":"saffron","kebab":"saffron","tone":"light","rgb":[244,196,48],"hsl":[45,90,57],"groups":["yellow"],"aliases":[]},{"bg":"#8B8000","name":"dark-yellow","kebab":"dark-yellow","tone":"dark","rgb":[139,128,0],"hsl":[55,100,27],"groups":["yellow"],"aliases":[]}];
// endregion second

// region final
const final: Array<Color> = [{
        "bg": "#5D8AA8",
        "fg": "#FFFFFF",
        "name": "Air Force blue",
        "kebab": "air-force-blue",
        "tone": "",
        "rgb": [93, 138, 168],
        "hsl": [204, 30.1, 51.2],
        "groups": [],
        "aliases": []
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
        "bg": "#E32636",
        "fg": "#FFFFFF",
        "name": "Alizarin crimson",
        "kebab": "alizarin-crimson",
        "tone": "",
        "rgb": [227, 38, 54],
        "hsl": [354.9, 77.1, 52],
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
        "tone": "",
        "rgb": [229, 43, 80],
        "hsl": [348.1, 78.2, 53.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFBF00",
        "fg": "#000000",
        "name": "Amber",
        "kebab": "amber",
        "tone": "",
        "rgb": [255, 191, 0],
        "hsl": [44.9, 100, 50],
        "groups": [],
        "aliases": []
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
        "tone": "",
        "rgb": [164, 198, 57],
        "hsl": [74.5, 55.3, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F2F3F4",
        "fg": "#000000",
        "name": "Anti-flash white",
        "kebab": "anti-flash-white",
        "tone": "",
        "rgb": [242, 243, 244],
        "hsl": [210, 8.3, 95.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#CD9575",
        "fg": "#000000",
        "name": "Antique brass",
        "kebab": "antique-brass",
        "tone": "",
        "rgb": [205, 149, 117],
        "hsl": [21.8, 46.8, 63.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#915C83",
        "fg": "#FFFFFF",
        "name": "Antique fuchsia",
        "kebab": "antique-fuchsia",
        "tone": "",
        "rgb": [145, 92, 131],
        "hsl": [315.8, 22.4, 46.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FAEBD7",
        "fg": "#000000",
        "name": "Antique white",
        "kebab": "antique-white",
        "tone": "",
        "rgb": [250, 235, 215],
        "hsl": [34.3, 77.8, 91.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#008000",
        "fg": "#FFFFFF",
        "name": "Ao",
        "kebab": "ao",
        "tone": "",
        "rgb": [0, 128, 0],
        "hsl": [120, 100, 25.1],
        "groups": [],
        "aliases": []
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
        "bg": "#00FFFF",
        "fg": "#000000",
        "name": "Aqua",
        "kebab": "aqua",
        "tone": "",
        "rgb": [0, 255, 255],
        "hsl": [180, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#7FFFD4",
        "fg": "#000000",
        "name": "Aquamarine",
        "kebab": "aquamarine",
        "tone": "",
        "rgb": [127, 255, 212],
        "hsl": [159.8, 100, 74.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#4B5320",
        "fg": "#FFFFFF",
        "name": "Army green",
        "kebab": "army-green",
        "tone": "",
        "rgb": [75, 83, 32],
        "hsl": [69.4, 44.3, 22.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E9D66B",
        "fg": "#000000",
        "name": "Arylide yellow",
        "kebab": "arylide-yellow",
        "tone": "",
        "rgb": [233, 214, 107],
        "hsl": [51, 74.1, 66.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#B2BEB5",
        "fg": "#000000",
        "name": "Ash grey",
        "kebab": "ash-grey",
        "tone": "",
        "rgb": [178, 190, 181],
        "hsl": [135, 8.5, 72.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#87A96B",
        "fg": "#000000",
        "name": "Asparagus",
        "kebab": "asparagus",
        "tone": "",
        "rgb": [135, 169, 107],
        "hsl": [92.9, 26.5, 54.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF9966",
        "fg": "#000000",
        "name": "Atomic tangerine",
        "kebab": "atomic-tangerine",
        "tone": "",
        "rgb": [255, 153, 102],
        "hsl": [20, 100, 70],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#A52A2A",
        "fg": "#FFFFFF",
        "name": "Auburn",
        "kebab": "auburn",
        "tone": "",
        "rgb": [165, 42, 42],
        "hsl": [0, 59.4, 40.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FDEE00",
        "fg": "#000000",
        "name": "Aureolin",
        "kebab": "aureolin",
        "tone": "",
        "rgb": [253, 238, 0],
        "hsl": [56.4, 100, 49.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#6E7F80",
        "fg": "#FFFFFF",
        "name": "AuroMetalSaurus",
        "kebab": "auro-metal-saurus",
        "tone": "",
        "rgb": [110, 127, 128],
        "hsl": [183.3, 7.6, 46.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF2052",
        "fg": "#FFFFFF",
        "name": "Awesome",
        "kebab": "awesome",
        "tone": "",
        "rgb": [255, 32, 82],
        "hsl": [346.5, 100, 56.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#007FFF",
        "fg": "#FFFFFF",
        "name": "Azure",
        "kebab": "azure",
        "tone": "",
        "rgb": [0, 127, 255],
        "hsl": [210.1, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F0FFFF",
        "fg": "#000000",
        "name": "Azure mist/web",
        "kebab": "azure-mist-web",
        "tone": "",
        "rgb": [240, 255, 255],
        "hsl": [180, 100, 97.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#89CFF0",
        "fg": "#000000",
        "name": "Baby blue",
        "kebab": "baby-blue",
        "tone": "",
        "rgb": [137, 207, 240],
        "hsl": [199.2, 77.4, 73.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#A1CAF1",
        "fg": "#000000",
        "name": "Baby blue eyes",
        "kebab": "baby-blue-eyes",
        "tone": "",
        "rgb": [161, 202, 241],
        "hsl": [209.3, 74.1, 78.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F4C2C2",
        "fg": "#000000",
        "name": "Baby pink",
        "kebab": "baby-pink",
        "tone": "",
        "rgb": [244, 194, 194],
        "hsl": [0, 69.4, 85.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#21ABCD",
        "fg": "#000000",
        "name": "Ball Blue",
        "kebab": "ball-blue",
        "tone": "",
        "rgb": [33, 171, 205],
        "hsl": [191.9, 72.3, 46.7],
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
        "tone": "",
        "rgb": [152, 119, 123],
        "hsl": [352.7, 13.8, 53.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#BCD4E6",
        "fg": "#000000",
        "name": "Beau blue",
        "kebab": "beau-blue",
        "tone": "",
        "rgb": [188, 212, 230],
        "hsl": [205.7, 45.7, 82],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#9F8170",
        "fg": "#000000",
        "name": "Beaver",
        "kebab": "beaver",
        "tone": "",
        "rgb": [159, 129, 112],
        "hsl": [21.7, 19.7, 53.1],
        "groups": [],
        "aliases": []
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
        "tone": "",
        "rgb": [49, 140, 231],
        "hsl": [210, 79.1, 54.9],
        "groups": [],
        "aliases": []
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
        "tone": "",
        "rgb": [102, 153, 204],
        "hsl": [210, 50, 60],
        "groups": [],
        "aliases": []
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
        "tone": "",
        "rgb": [138, 43, 226],
        "hsl": [271.1, 75.9, 52.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#8A2BE2",
        "fg": "#FFFFFF",
        "name": "Blue violet",
        "kebab": "blue-violet",
        "tone": "",
        "rgb": [138, 43, 226],
        "hsl": [271.1, 75.9, 52.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#DE5D83",
        "fg": "#000000",
        "name": "Blush",
        "kebab": "blush",
        "tone": "",
        "rgb": [222, 93, 131],
        "hsl": [342.3, 66.2, 61.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#79443B",
        "fg": "#FFFFFF",
        "name": "Bole",
        "kebab": "bole",
        "tone": "",
        "rgb": [121, 68, 59],
        "hsl": [8.7, 34.4, 35.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#0095B6",
        "fg": "#FFFFFF",
        "name": "Bondi blue",
        "kebab": "bondi-blue",
        "tone": "",
        "rgb": [0, 149, 182],
        "hsl": [190.9, 100, 35.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E3DAC9",
        "fg": "#000000",
        "name": "Bone",
        "kebab": "bone",
        "tone": "",
        "rgb": [227, 218, 201],
        "hsl": [39.2, 31.7, 83.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#CC0000",
        "fg": "#FFFFFF",
        "name": "Boston University Red",
        "kebab": "boston-university-red",
        "tone": "",
        "rgb": [204, 0, 0],
        "hsl": [0, 100, 40],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#006A4E",
        "fg": "#FFFFFF",
        "name": "Bottle green",
        "kebab": "bottle-green",
        "tone": "",
        "rgb": [0, 106, 78],
        "hsl": [164.2, 100, 20.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#873260",
        "fg": "#FFFFFF",
        "name": "Boysenberry",
        "kebab": "boysenberry",
        "tone": "",
        "rgb": [135, 50, 96],
        "hsl": [327.5, 45.9, 36.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#0070FF",
        "fg": "#FFFFFF",
        "name": "Brandeis blue",
        "kebab": "brandeis-blue",
        "tone": "",
        "rgb": [0, 112, 255],
        "hsl": [213.6, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#B5A642",
        "fg": "#000000",
        "name": "Brass",
        "kebab": "brass",
        "tone": "",
        "rgb": [181, 166, 66],
        "hsl": [52.2, 46.6, 48.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#CB4154",
        "fg": "#FFFFFF",
        "name": "Brick red",
        "kebab": "brick-red",
        "tone": "",
        "rgb": [203, 65, 84],
        "hsl": [351.7, 57, 52.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#1DACD6",
        "fg": "#000000",
        "name": "Bright cerulean",
        "kebab": "bright-cerulean",
        "tone": "",
        "rgb": [29, 172, 214],
        "hsl": [193.6, 76.1, 47.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#66FF00",
        "fg": "#000000",
        "name": "Bright green",
        "kebab": "bright-green",
        "tone": "",
        "rgb": [102, 255, 0],
        "hsl": [96, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#BF94E4",
        "fg": "#000000",
        "name": "Bright lavender",
        "kebab": "bright-lavender",
        "tone": "",
        "rgb": [191, 148, 228],
        "hsl": [272.3, 59.7, 73.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#C32148",
        "fg": "#FFFFFF",
        "name": "Bright maroon",
        "kebab": "bright-maroon",
        "tone": "",
        "rgb": [195, 33, 72],
        "hsl": [345.6, 71.1, 44.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF007F",
        "fg": "#FFFFFF",
        "name": "Bright pink",
        "kebab": "bright-pink",
        "tone": "",
        "rgb": [255, 0, 127],
        "hsl": [330.1, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#08E8DE",
        "fg": "#000000",
        "name": "Bright turquoise",
        "kebab": "bright-turquoise",
        "tone": "",
        "rgb": [8, 232, 222],
        "hsl": [177.3, 93.3, 47.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#D19FE8",
        "fg": "#000000",
        "name": "Bright ube",
        "kebab": "bright-ube",
        "tone": "",
        "rgb": [209, 159, 232],
        "hsl": [281.1, 61.3, 76.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F4BBFF",
        "fg": "#000000",
        "name": "Brilliant lavender",
        "kebab": "brilliant-lavender",
        "tone": "",
        "rgb": [244, 187, 255],
        "hsl": [290.3, 100, 86.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF55A3",
        "fg": "#000000",
        "name": "Brilliant rose",
        "kebab": "brilliant-rose",
        "tone": "",
        "rgb": [255, 85, 163],
        "hsl": [332.5, 100, 66.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FB607F",
        "fg": "#000000",
        "name": "Brink pink",
        "kebab": "brink-pink",
        "tone": "",
        "rgb": [251, 96, 127],
        "hsl": [348, 95.1, 68],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#004225",
        "fg": "#FFFFFF",
        "name": "British racing green",
        "kebab": "british-racing-green",
        "tone": "",
        "rgb": [0, 66, 37],
        "hsl": [153.6, 100, 12.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#CD7F32",
        "fg": "#000000",
        "name": "Bronze",
        "kebab": "bronze",
        "tone": "",
        "rgb": [205, 127, 50],
        "hsl": [29.8, 60.8, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#A52A2A",
        "fg": "#FFFFFF",
        "name": "Brown",
        "kebab": "brown",
        "tone": "",
        "rgb": [165, 42, 42],
        "hsl": [0, 59.4, 40.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFC1CC",
        "fg": "#000000",
        "name": "Bubble gum",
        "kebab": "bubble-gum",
        "tone": "",
        "rgb": [255, 193, 204],
        "hsl": [349.4, 100, 87.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E7FEFF",
        "fg": "#000000",
        "name": "Bubbles",
        "kebab": "bubbles",
        "tone": "",
        "rgb": [231, 254, 255],
        "hsl": [182.5, 100, 95.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F0DC82",
        "fg": "#000000",
        "name": "Buff",
        "kebab": "buff",
        "tone": "",
        "rgb": [240, 220, 130],
        "hsl": [49.1, 78.6, 72.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#480607",
        "fg": "#FFFFFF",
        "name": "Bulgarian rose",
        "kebab": "bulgarian-rose",
        "tone": "",
        "rgb": [72, 6, 7],
        "hsl": [359.1, 84.6, 15.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#800020",
        "fg": "#FFFFFF",
        "name": "Burgundy",
        "kebab": "burgundy",
        "tone": "",
        "rgb": [128, 0, 32],
        "hsl": [345, 100, 25.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#DEB887",
        "fg": "#000000",
        "name": "Burlywood",
        "kebab": "burlywood",
        "tone": "",
        "rgb": [222, 184, 135],
        "hsl": [33.8, 56.9, 70],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#CC5500",
        "fg": "#FFFFFF",
        "name": "Burnt orange",
        "kebab": "burnt-orange",
        "tone": "",
        "rgb": [204, 85, 0],
        "hsl": [25, 100, 40],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E97451",
        "fg": "#000000",
        "name": "Burnt sienna",
        "kebab": "burnt-sienna",
        "tone": "",
        "rgb": [233, 116, 81],
        "hsl": [13.8, 77.6, 61.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#8A3324",
        "fg": "#FFFFFF",
        "name": "Burnt umber",
        "kebab": "burnt-umber",
        "tone": "",
        "rgb": [138, 51, 36],
        "hsl": [8.8, 58.6, 34.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#BD33A4",
        "fg": "#FFFFFF",
        "name": "Byzantine",
        "kebab": "byzantine",
        "tone": "",
        "rgb": [189, 51, 164],
        "hsl": [310.9, 57.5, 47.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#702963",
        "fg": "#FFFFFF",
        "name": "Byzantium",
        "kebab": "byzantium",
        "tone": "",
        "rgb": [112, 41, 99],
        "hsl": [311, 46.4, 30],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#007AA5",
        "fg": "#FFFFFF",
        "name": "CG Blue",
        "kebab": "cg-blue",
        "tone": "",
        "rgb": [0, 122, 165],
        "hsl": [195.6, 100, 32.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E03C31",
        "fg": "#FFFFFF",
        "name": "CG Red",
        "kebab": "cg-red",
        "tone": "",
        "rgb": [224, 60, 49],
        "hsl": [3.8, 73.8, 53.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#536872",
        "fg": "#FFFFFF",
        "name": "Cadet",
        "kebab": "cadet",
        "tone": "",
        "rgb": [83, 104, 114],
        "hsl": [199.4, 15.7, 38.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#5F9EA0",
        "fg": "#000000",
        "name": "Cadet blue",
        "kebab": "cadet-blue",
        "tone": "",
        "rgb": [95, 158, 160],
        "hsl": [181.8, 25.5, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#91A3B0",
        "fg": "#000000",
        "name": "Cadet grey",
        "kebab": "cadet-grey",
        "tone": "",
        "rgb": [145, 163, 176],
        "hsl": [205.2, 16.4, 62.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#006B3C",
        "fg": "#FFFFFF",
        "name": "Cadmium green",
        "kebab": "cadmium-green",
        "tone": "",
        "rgb": [0, 107, 60],
        "hsl": [153.6, 100, 21],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#ED872D",
        "fg": "#000000",
        "name": "Cadmium orange",
        "kebab": "cadmium-orange",
        "tone": "",
        "rgb": [237, 135, 45],
        "hsl": [28.1, 84.2, 55.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E30022",
        "fg": "#FFFFFF",
        "name": "Cadmium red",
        "kebab": "cadmium-red",
        "tone": "",
        "rgb": [227, 0, 34],
        "hsl": [351, 100, 44.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFF600",
        "fg": "#000000",
        "name": "Cadmium yellow",
        "kebab": "cadmium-yellow",
        "tone": "",
        "rgb": [255, 246, 0],
        "hsl": [57.9, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#A67B5B",
        "fg": "#000000",
        "name": "Café au lait",
        "kebab": "caf-au-lait",
        "tone": "",
        "rgb": [166, 123, 91],
        "hsl": [25.6, 29.6, 50.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#4B3621",
        "fg": "#FFFFFF",
        "name": "Café noir",
        "kebab": "caf-noir",
        "tone": "",
        "rgb": [75, 54, 33],
        "hsl": [30, 38.9, 21.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#1E4D2B",
        "fg": "#FFFFFF",
        "name": "Cal Poly Pomona green",
        "kebab": "cal-poly-pomona-green",
        "tone": "",
        "rgb": [30, 77, 43],
        "hsl": [136.6, 43.9, 21],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#A3C1AD",
        "fg": "#000000",
        "name": "Cambridge Blue",
        "kebab": "cambridge-blue",
        "tone": "",
        "rgb": [163, 193, 173],
        "hsl": [140, 19.5, 69.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#C19A6B",
        "fg": "#000000",
        "name": "Camel",
        "kebab": "camel",
        "tone": "",
        "rgb": [193, 154, 107],
        "hsl": [32.8, 41, 58.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#78866B",
        "fg": "#FFFFFF",
        "name": "Camouflage green",
        "kebab": "camouflage-green",
        "tone": "",
        "rgb": [120, 134, 107],
        "hsl": [91.1, 11.2, 47.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFFF99",
        "fg": "#000000",
        "name": "Canary",
        "kebab": "canary",
        "tone": "",
        "rgb": [255, 255, 153],
        "hsl": [60, 100, 80],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFEF00",
        "fg": "#000000",
        "name": "Canary yellow",
        "kebab": "canary-yellow",
        "tone": "",
        "rgb": [255, 239, 0],
        "hsl": [56.2, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF0800",
        "fg": "#FFFFFF",
        "name": "Candy apple red",
        "kebab": "candy-apple-red",
        "tone": "",
        "rgb": [255, 8, 0],
        "hsl": [1.9, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E4717A",
        "fg": "#000000",
        "name": "Candy pink",
        "kebab": "candy-pink",
        "tone": "",
        "rgb": [228, 113, 122],
        "hsl": [355.3, 68, 66.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#00BFFF",
        "fg": "#000000",
        "name": "Capri",
        "kebab": "capri",
        "tone": "",
        "rgb": [0, 191, 255],
        "hsl": [195.1, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#592720",
        "fg": "#FFFFFF",
        "name": "Caput mortuum",
        "kebab": "caput-mortuum",
        "tone": "",
        "rgb": [89, 39, 32],
        "hsl": [7.4, 47.1, 23.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#C41E3A",
        "fg": "#FFFFFF",
        "name": "Cardinal",
        "kebab": "cardinal",
        "tone": "",
        "rgb": [196, 30, 58],
        "hsl": [349.9, 73.5, 44.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#00CC99",
        "fg": "#000000",
        "name": "Caribbean green",
        "kebab": "caribbean-green",
        "tone": "",
        "rgb": [0, 204, 153],
        "hsl": [165, 100, 40],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF0040",
        "fg": "#FFFFFF",
        "name": "Carmine",
        "kebab": "carmine",
        "tone": "",
        "rgb": [255, 0, 64],
        "hsl": [344.9, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#EB4C42",
        "fg": "#FFFFFF",
        "name": "Carmine pink",
        "kebab": "carmine-pink",
        "tone": "",
        "rgb": [235, 76, 66],
        "hsl": [3.6, 80.9, 59],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF0038",
        "fg": "#FFFFFF",
        "name": "Carmine red",
        "kebab": "carmine-red",
        "tone": "",
        "rgb": [255, 0, 56],
        "hsl": [346.8, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFA6C9",
        "fg": "#000000",
        "name": "Carnation pink",
        "kebab": "carnation-pink",
        "tone": "",
        "rgb": [255, 166, 201],
        "hsl": [336.4, 100, 82.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#B31B1B",
        "fg": "#FFFFFF",
        "name": "Carnelian",
        "kebab": "carnelian",
        "tone": "",
        "rgb": [179, 27, 27],
        "hsl": [0, 73.8, 40.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#99BADD",
        "fg": "#000000",
        "name": "Carolina blue",
        "kebab": "carolina-blue",
        "tone": "",
        "rgb": [153, 186, 221],
        "hsl": [210.9, 50, 73.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#ED9121",
        "fg": "#000000",
        "name": "Carrot orange",
        "kebab": "carrot-orange",
        "tone": "",
        "rgb": [237, 145, 33],
        "hsl": [32.9, 85, 52.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#ACE1AF",
        "fg": "#000000",
        "name": "Celadon",
        "kebab": "celadon",
        "tone": "",
        "rgb": [172, 225, 175],
        "hsl": [123.4, 46.9, 77.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#B2FFFF",
        "fg": "#000000",
        "name": "Celeste",
        "kebab": "celeste",
        "tone": "",
        "rgb": [178, 255, 255],
        "hsl": [180, 100, 84.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#4997D0",
        "fg": "#000000",
        "name": "Celestial blue",
        "kebab": "celestial-blue",
        "tone": "",
        "rgb": [73, 151, 208],
        "hsl": [205.3, 59, 55.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#DE3163",
        "fg": "#FFFFFF",
        "name": "Cerise",
        "kebab": "cerise",
        "tone": "",
        "rgb": [222, 49, 99],
        "hsl": [342.7, 72.4, 53.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#EC3B83",
        "fg": "#FFFFFF",
        "name": "Cerise pink",
        "kebab": "cerise-pink",
        "tone": "",
        "rgb": [236, 59, 131],
        "hsl": [335.6, 82.3, 57.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#007BA7",
        "fg": "#FFFFFF",
        "name": "Cerulean",
        "kebab": "cerulean",
        "tone": "",
        "rgb": [0, 123, 167],
        "hsl": [195.8, 100, 32.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#2A52BE",
        "fg": "#FFFFFF",
        "name": "Cerulean blue",
        "kebab": "cerulean-blue",
        "tone": "",
        "rgb": [42, 82, 190],
        "hsl": [223.8, 63.8, 45.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#A0785A",
        "fg": "#FFFFFF",
        "name": "Chamoisee",
        "kebab": "chamoisee",
        "tone": "",
        "rgb": [160, 120, 90],
        "hsl": [25.7, 28, 49],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FAD6A5",
        "fg": "#000000",
        "name": "Champagne",
        "kebab": "champagne",
        "tone": "",
        "rgb": [250, 214, 165],
        "hsl": [34.6, 89.5, 81.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#36454F",
        "fg": "#FFFFFF",
        "name": "Charcoal",
        "kebab": "charcoal",
        "tone": "",
        "rgb": [54, 69, 79],
        "hsl": [204, 18.8, 26.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#7FFF00",
        "fg": "#000000",
        "name": "Chartreuse",
        "kebab": "chartreuse",
        "tone": "",
        "rgb": [127, 255, 0],
        "hsl": [90.1, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#DE3163",
        "fg": "#FFFFFF",
        "name": "Cherry",
        "kebab": "cherry",
        "tone": "",
        "rgb": [222, 49, 99],
        "hsl": [342.7, 72.4, 53.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFB7C5",
        "fg": "#000000",
        "name": "Cherry blossom pink",
        "kebab": "cherry-blossom-pink",
        "tone": "",
        "rgb": [255, 183, 197],
        "hsl": [348.3, 100, 85.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#CD5C5C",
        "fg": "#FFFFFF",
        "name": "Chestnut",
        "kebab": "chestnut",
        "tone": "",
        "rgb": [205, 92, 92],
        "hsl": [0, 53.1, 58.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#D2691E",
        "fg": "#FFFFFF",
        "name": "Chocolate",
        "kebab": "chocolate",
        "tone": "",
        "rgb": [210, 105, 30],
        "hsl": [25, 75, 47.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFA700",
        "fg": "#000000",
        "name": "Chrome yellow",
        "kebab": "chrome-yellow",
        "tone": "",
        "rgb": [255, 167, 0],
        "hsl": [39.3, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#98817B",
        "fg": "#000000",
        "name": "Cinereous",
        "kebab": "cinereous",
        "tone": "",
        "rgb": [152, 129, 123],
        "hsl": [12.4, 12.3, 53.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E34234",
        "fg": "#FFFFFF",
        "name": "Cinnabar",
        "kebab": "cinnabar",
        "tone": "",
        "rgb": [227, 66, 52],
        "hsl": [4.8, 75.8, 54.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#D2691E",
        "fg": "#FFFFFF",
        "name": "Cinnamon",
        "kebab": "cinnamon",
        "tone": "",
        "rgb": [210, 105, 30],
        "hsl": [25, 75, 47.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E4D00A",
        "fg": "#000000",
        "name": "Citrine",
        "kebab": "citrine",
        "tone": "",
        "rgb": [228, 208, 10],
        "hsl": [54.5, 91.6, 46.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FBCCE7",
        "fg": "#000000",
        "name": "Classic rose",
        "kebab": "classic-rose",
        "tone": "",
        "rgb": [251, 204, 231],
        "hsl": [325.5, 85.5, 89.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#0047AB",
        "fg": "#FFFFFF",
        "name": "Cobalt",
        "kebab": "cobalt",
        "tone": "",
        "rgb": [0, 71, 171],
        "hsl": [215.1, 100, 33.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#D2691E",
        "fg": "#FFFFFF",
        "name": "Cocoa brown",
        "kebab": "cocoa-brown",
        "tone": "",
        "rgb": [210, 105, 30],
        "hsl": [25, 75, 47.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#6F4E37",
        "fg": "#FFFFFF",
        "name": "Coffee",
        "kebab": "coffee",
        "tone": "",
        "rgb": [111, 78, 55],
        "hsl": [24.6, 33.7, 32.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#9BDDFF",
        "fg": "#000000",
        "name": "Columbia blue",
        "kebab": "columbia-blue",
        "tone": "",
        "rgb": [155, 221, 255],
        "hsl": [200.4, 100, 80.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#002E63",
        "fg": "#FFFFFF",
        "name": "Cool black",
        "kebab": "cool-black",
        "tone": "",
        "rgb": [0, 46, 99],
        "hsl": [212.1, 100, 19.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#8C92AC",
        "fg": "#000000",
        "name": "Cool grey",
        "kebab": "cool-grey",
        "tone": "",
        "rgb": [140, 146, 172],
        "hsl": [228.8, 16.2, 61.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#B87333",
        "fg": "#FFFFFF",
        "name": "Copper",
        "kebab": "copper",
        "tone": "",
        "rgb": [184, 115, 51],
        "hsl": [28.9, 56.6, 46.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#996666",
        "fg": "#FFFFFF",
        "name": "Copper rose",
        "kebab": "copper-rose",
        "tone": "",
        "rgb": [153, 102, 102],
        "hsl": [0, 20, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF3800",
        "fg": "#FFFFFF",
        "name": "Coquelicot",
        "kebab": "coquelicot",
        "tone": "",
        "rgb": [255, 56, 0],
        "hsl": [13.2, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF7F50",
        "fg": "#000000",
        "name": "Coral",
        "kebab": "coral",
        "tone": "",
        "rgb": [255, 127, 80],
        "hsl": [16.1, 100, 65.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F88379",
        "fg": "#000000",
        "name": "Coral pink",
        "kebab": "coral-pink",
        "tone": "",
        "rgb": [248, 131, 121],
        "hsl": [4.7, 90.1, 72.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF4040",
        "fg": "#FFFFFF",
        "name": "Coral red",
        "kebab": "coral-red",
        "tone": "",
        "rgb": [255, 64, 64],
        "hsl": [0, 100, 62.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#893F45",
        "fg": "#FFFFFF",
        "name": "Cordovan",
        "kebab": "cordovan",
        "tone": "",
        "rgb": [137, 63, 69],
        "hsl": [355.1, 37, 39.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FBEC5D",
        "fg": "#000000",
        "name": "Corn",
        "kebab": "corn",
        "tone": "",
        "rgb": [251, 236, 93],
        "hsl": [54.3, 95.2, 67.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#B31B1B",
        "fg": "#FFFFFF",
        "name": "Cornell Red",
        "kebab": "cornell-red",
        "tone": "",
        "rgb": [179, 27, 27],
        "hsl": [0, 73.8, 40.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#9ACEEB",
        "fg": "#000000",
        "name": "Cornflower",
        "kebab": "cornflower",
        "tone": "",
        "rgb": [154, 206, 235],
        "hsl": [201.5, 66.9, 76.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#6495ED",
        "fg": "#000000",
        "name": "Cornflower blue",
        "kebab": "cornflower-blue",
        "tone": "",
        "rgb": [100, 149, 237],
        "hsl": [218.5, 79.2, 66.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFF8DC",
        "fg": "#000000",
        "name": "Cornsilk",
        "kebab": "cornsilk",
        "tone": "",
        "rgb": [255, 248, 220],
        "hsl": [48, 100, 93.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFF8E7",
        "fg": "#000000",
        "name": "Cosmic latte",
        "kebab": "cosmic-latte",
        "tone": "",
        "rgb": [255, 248, 231],
        "hsl": [42.5, 100, 95.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFBCD9",
        "fg": "#000000",
        "name": "Cotton candy",
        "kebab": "cotton-candy",
        "tone": "",
        "rgb": [255, 188, 217],
        "hsl": [334, 100, 86.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFFDD0",
        "fg": "#000000",
        "name": "Cream",
        "kebab": "cream",
        "tone": "",
        "rgb": [255, 253, 208],
        "hsl": [57.4, 100, 90.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#DC143C",
        "fg": "#FFFFFF",
        "name": "Crimson",
        "kebab": "crimson",
        "tone": "",
        "rgb": [220, 20, 60],
        "hsl": [348, 83.3, 47.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#990000",
        "fg": "#FFFFFF",
        "name": "Crimson Red",
        "kebab": "crimson-red",
        "tone": "",
        "rgb": [153, 0, 0],
        "hsl": [0, 100, 30],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#BE0032",
        "fg": "#FFFFFF",
        "name": "Crimson glory",
        "kebab": "crimson-glory",
        "tone": "",
        "rgb": [190, 0, 50],
        "hsl": [344.2, 100, 37.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#00FFFF",
        "fg": "#000000",
        "name": "Cyan",
        "kebab": "cyan",
        "tone": "",
        "rgb": [0, 255, 255],
        "hsl": [180, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFFF31",
        "fg": "#000000",
        "name": "Daffodil",
        "kebab": "daffodil",
        "tone": "",
        "rgb": [255, 255, 49],
        "hsl": [60, 100, 59.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F0E130",
        "fg": "#000000",
        "name": "Dandelion",
        "kebab": "dandelion",
        "tone": "",
        "rgb": [240, 225, 48],
        "hsl": [55.3, 86.5, 56.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#00008B",
        "fg": "#FFFFFF",
        "name": "Dark blue",
        "kebab": "dark-blue",
        "tone": "",
        "rgb": [0, 0, 139],
        "hsl": [240, 100, 27.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#654321",
        "fg": "#FFFFFF",
        "name": "Dark brown",
        "kebab": "dark-brown",
        "tone": "",
        "rgb": [101, 67, 33],
        "hsl": [30, 50.7, 26.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#5D3954",
        "fg": "#FFFFFF",
        "name": "Dark byzantium",
        "kebab": "dark-byzantium",
        "tone": "",
        "rgb": [93, 57, 84],
        "hsl": [315, 24, 29.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#A40000",
        "fg": "#FFFFFF",
        "name": "Dark candy apple red",
        "kebab": "dark-candy-apple-red",
        "tone": "",
        "rgb": [164, 0, 0],
        "hsl": [0, 100, 32.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#08457E",
        "fg": "#FFFFFF",
        "name": "Dark cerulean",
        "kebab": "dark-cerulean",
        "tone": "",
        "rgb": [8, 69, 126],
        "hsl": [209, 88.1, 26.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#986960",
        "fg": "#FFFFFF",
        "name": "Dark chestnut",
        "kebab": "dark-chestnut",
        "tone": "",
        "rgb": [152, 105, 96],
        "hsl": [9.6, 22.6, 48.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#CD5B45",
        "fg": "#FFFFFF",
        "name": "Dark coral",
        "kebab": "dark-coral",
        "tone": "",
        "rgb": [205, 91, 69],
        "hsl": [9.7, 57.6, 53.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#008B8B",
        "fg": "#FFFFFF",
        "name": "Dark cyan",
        "kebab": "dark-cyan",
        "tone": "",
        "rgb": [0, 139, 139],
        "hsl": [180, 100, 27.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#536878",
        "fg": "#FFFFFF",
        "name": "Dark electric blue",
        "kebab": "dark-electric-blue",
        "tone": "",
        "rgb": [83, 104, 120],
        "hsl": [205.9, 18.2, 39.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#B8860B",
        "fg": "#000000",
        "name": "Dark goldenrod",
        "kebab": "dark-goldenrod",
        "tone": "",
        "rgb": [184, 134, 11],
        "hsl": [42.7, 88.7, 38.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#A9A9A9",
        "fg": "#000000",
        "name": "Dark gray",
        "kebab": "dark-gray",
        "tone": "",
        "rgb": [169, 169, 169],
        "hsl": [0, 0, 66.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#013220",
        "fg": "#FFFFFF",
        "name": "Dark green",
        "kebab": "dark-green",
        "tone": "",
        "rgb": [1, 50, 32],
        "hsl": [158, 96.1, 10],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#1A2421",
        "fg": "#FFFFFF",
        "name": "Dark jungle green",
        "kebab": "dark-jungle-green",
        "tone": "",
        "rgb": [26, 36, 33],
        "hsl": [162, 16.1, 12.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#BDB76B",
        "fg": "#000000",
        "name": "Dark khaki",
        "kebab": "dark-khaki",
        "tone": "",
        "rgb": [189, 183, 107],
        "hsl": [55.6, 38.3, 58],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#483C32",
        "fg": "#FFFFFF",
        "name": "Dark lava",
        "kebab": "dark-lava",
        "tone": "",
        "rgb": [72, 60, 50],
        "hsl": [27.3, 18, 23.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#734F96",
        "fg": "#FFFFFF",
        "name": "Dark lavender",
        "kebab": "dark-lavender",
        "tone": "",
        "rgb": [115, 79, 150],
        "hsl": [270.4, 31, 44.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#8B008B",
        "fg": "#FFFFFF",
        "name": "Dark magenta",
        "kebab": "dark-magenta",
        "tone": "",
        "rgb": [139, 0, 139],
        "hsl": [300, 100, 27.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#003366",
        "fg": "#FFFFFF",
        "name": "Dark midnight blue",
        "kebab": "dark-midnight-blue",
        "tone": "",
        "rgb": [0, 51, 102],
        "hsl": [210, 100, 20],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#556B2F",
        "fg": "#FFFFFF",
        "name": "Dark olive green",
        "kebab": "dark-olive-green",
        "tone": "",
        "rgb": [85, 107, 47],
        "hsl": [82, 39, 30.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF8C00",
        "fg": "#000000",
        "name": "Dark orange",
        "kebab": "dark-orange",
        "tone": "",
        "rgb": [255, 140, 0],
        "hsl": [32.9, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#9932CC",
        "fg": "#FFFFFF",
        "name": "Dark orchid",
        "kebab": "dark-orchid",
        "tone": "",
        "rgb": [153, 50, 204],
        "hsl": [280.1, 60.6, 49.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#779ECB",
        "fg": "#000000",
        "name": "Dark pastel blue",
        "kebab": "dark-pastel-blue",
        "tone": "",
        "rgb": [119, 158, 203],
        "hsl": [212.1, 44.7, 63.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#03C03C",
        "fg": "#FFFFFF",
        "name": "Dark pastel green",
        "kebab": "dark-pastel-green",
        "tone": "",
        "rgb": [3, 192, 60],
        "hsl": [138.1, 96.9, 38.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#966FD6",
        "fg": "#000000",
        "name": "Dark pastel purple",
        "kebab": "dark-pastel-purple",
        "tone": "",
        "rgb": [150, 111, 214],
        "hsl": [262.7, 55.7, 63.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#C23B22",
        "fg": "#FFFFFF",
        "name": "Dark pastel red",
        "kebab": "dark-pastel-red",
        "tone": "",
        "rgb": [194, 59, 34],
        "hsl": [9.4, 70.2, 44.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E75480",
        "fg": "#000000",
        "name": "Dark pink",
        "kebab": "dark-pink",
        "tone": "",
        "rgb": [231, 84, 128],
        "hsl": [342, 75.4, 61.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#003399",
        "fg": "#FFFFFF",
        "name": "Dark powder blue",
        "kebab": "dark-powder-blue",
        "tone": "",
        "rgb": [0, 51, 153],
        "hsl": [220, 100, 30],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#872657",
        "fg": "#FFFFFF",
        "name": "Dark raspberry",
        "kebab": "dark-raspberry",
        "tone": "",
        "rgb": [135, 38, 87],
        "hsl": [329.7, 56.1, 33.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#8B0000",
        "fg": "#FFFFFF",
        "name": "Dark red",
        "kebab": "dark-red",
        "tone": "",
        "rgb": [139, 0, 0],
        "hsl": [0, 100, 27.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E9967A",
        "fg": "#000000",
        "name": "Dark salmon",
        "kebab": "dark-salmon",
        "tone": "",
        "rgb": [233, 150, 122],
        "hsl": [15.1, 71.6, 69.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#560319",
        "fg": "#FFFFFF",
        "name": "Dark scarlet",
        "kebab": "dark-scarlet",
        "tone": "",
        "rgb": [86, 3, 25],
        "hsl": [344.1, 93.3, 17.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#8FBC8F",
        "fg": "#000000",
        "name": "Dark sea green",
        "kebab": "dark-sea-green",
        "tone": "",
        "rgb": [143, 188, 143],
        "hsl": [120, 25.1, 64.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#3C1414",
        "fg": "#FFFFFF",
        "name": "Dark sienna",
        "kebab": "dark-sienna",
        "tone": "",
        "rgb": [60, 20, 20],
        "hsl": [0, 50, 15.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#483D8B",
        "fg": "#FFFFFF",
        "name": "Dark slate blue",
        "kebab": "dark-slate-blue",
        "tone": "",
        "rgb": [72, 61, 139],
        "hsl": [248.5, 39, 39.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#2F4F4F",
        "fg": "#FFFFFF",
        "name": "Dark slate gray",
        "kebab": "dark-slate-gray",
        "tone": "",
        "rgb": [47, 79, 79],
        "hsl": [180, 25.4, 24.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#177245",
        "fg": "#FFFFFF",
        "name": "Dark spring green",
        "kebab": "dark-spring-green",
        "tone": "",
        "rgb": [23, 114, 69],
        "hsl": [150.3, 66.4, 26.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#918151",
        "fg": "#FFFFFF",
        "name": "Dark tan",
        "kebab": "dark-tan",
        "tone": "",
        "rgb": [145, 129, 81],
        "hsl": [45, 28.3, 44.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFA812",
        "fg": "#000000",
        "name": "Dark tangerine",
        "kebab": "dark-tangerine",
        "tone": "",
        "rgb": [255, 168, 18],
        "hsl": [38, 100, 53.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#483C32",
        "fg": "#FFFFFF",
        "name": "Dark taupe",
        "kebab": "dark-taupe",
        "tone": "",
        "rgb": [72, 60, 50],
        "hsl": [27.3, 18, 23.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#CC4E5C",
        "fg": "#FFFFFF",
        "name": "Dark terra cotta",
        "kebab": "dark-terra-cotta",
        "tone": "",
        "rgb": [204, 78, 92],
        "hsl": [353.3, 55.3, 55.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#00CED1",
        "fg": "#000000",
        "name": "Dark turquoise",
        "kebab": "dark-turquoise",
        "tone": "",
        "rgb": [0, 206, 209],
        "hsl": [180.9, 100, 41],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#9400D3",
        "fg": "#FFFFFF",
        "name": "Dark violet",
        "kebab": "dark-violet",
        "tone": "",
        "rgb": [148, 0, 211],
        "hsl": [282.1, 100, 41.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#00693E",
        "fg": "#FFFFFF",
        "name": "Dartmouth green",
        "kebab": "dartmouth-green",
        "tone": "",
        "rgb": [0, 105, 62],
        "hsl": [155.4, 100, 20.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#555555",
        "fg": "#FFFFFF",
        "name": "Davy grey",
        "kebab": "davy-grey",
        "tone": "",
        "rgb": [85, 85, 85],
        "hsl": [0, 0, 33.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#D70A53",
        "fg": "#FFFFFF",
        "name": "Debian red",
        "kebab": "debian-red",
        "tone": "",
        "rgb": [215, 10, 83],
        "hsl": [338.6, 91.1, 44.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#A9203E",
        "fg": "#FFFFFF",
        "name": "Deep carmine",
        "kebab": "deep-carmine",
        "tone": "",
        "rgb": [169, 32, 62],
        "hsl": [346.9, 68.2, 39.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#EF3038",
        "fg": "#FFFFFF",
        "name": "Deep carmine pink",
        "kebab": "deep-carmine-pink",
        "tone": "",
        "rgb": [239, 48, 56],
        "hsl": [357.5, 85.7, 56.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E9692C",
        "fg": "#000000",
        "name": "Deep carrot orange",
        "kebab": "deep-carrot-orange",
        "tone": "",
        "rgb": [233, 105, 44],
        "hsl": [19.4, 81.1, 54.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#DA3287",
        "fg": "#FFFFFF",
        "name": "Deep cerise",
        "kebab": "deep-cerise",
        "tone": "",
        "rgb": [218, 50, 135],
        "hsl": [329.6, 69.4, 52.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FAD6A5",
        "fg": "#000000",
        "name": "Deep champagne",
        "kebab": "deep-champagne",
        "tone": "",
        "rgb": [250, 214, 165],
        "hsl": [34.6, 89.5, 81.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#B94E48",
        "fg": "#FFFFFF",
        "name": "Deep chestnut",
        "kebab": "deep-chestnut",
        "tone": "",
        "rgb": [185, 78, 72],
        "hsl": [3.2, 44.7, 50.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#704241",
        "fg": "#FFFFFF",
        "name": "Deep coffee",
        "kebab": "deep-coffee",
        "tone": "",
        "rgb": [112, 66, 65],
        "hsl": [1.3, 26.6, 34.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#C154C1",
        "fg": "#FFFFFF",
        "name": "Deep fuchsia",
        "kebab": "deep-fuchsia",
        "tone": "",
        "rgb": [193, 84, 193],
        "hsl": [300, 46.8, 54.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#004B49",
        "fg": "#FFFFFF",
        "name": "Deep jungle green",
        "kebab": "deep-jungle-green",
        "tone": "",
        "rgb": [0, 75, 73],
        "hsl": [178.4, 100, 14.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#9955BB",
        "fg": "#FFFFFF",
        "name": "Deep lilac",
        "kebab": "deep-lilac",
        "tone": "",
        "rgb": [153, 85, 187],
        "hsl": [280, 42.9, 53.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#CC00CC",
        "fg": "#FFFFFF",
        "name": "Deep magenta",
        "kebab": "deep-magenta",
        "tone": "",
        "rgb": [204, 0, 204],
        "hsl": [300, 100, 40],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFCBA4",
        "fg": "#000000",
        "name": "Deep peach",
        "kebab": "deep-peach",
        "tone": "",
        "rgb": [255, 203, 164],
        "hsl": [25.7, 100, 82.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF1493",
        "fg": "#FFFFFF",
        "name": "Deep pink",
        "kebab": "deep-pink",
        "tone": "",
        "rgb": [255, 20, 147],
        "hsl": [327.6, 100, 53.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF9933",
        "fg": "#000000",
        "name": "Deep saffron",
        "kebab": "deep-saffron",
        "tone": "",
        "rgb": [255, 153, 51],
        "hsl": [30, 100, 60],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#00BFFF",
        "fg": "#000000",
        "name": "Deep sky blue",
        "kebab": "deep-sky-blue",
        "tone": "",
        "rgb": [0, 191, 255],
        "hsl": [195.1, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#1560BD",
        "fg": "#FFFFFF",
        "name": "Denim",
        "kebab": "denim",
        "tone": "",
        "rgb": [21, 96, 189],
        "hsl": [213.2, 80, 41.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#C19A6B",
        "fg": "#000000",
        "name": "Desert",
        "kebab": "desert",
        "tone": "",
        "rgb": [193, 154, 107],
        "hsl": [32.8, 41, 58.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#EDC9AF",
        "fg": "#000000",
        "name": "Desert sand",
        "kebab": "desert-sand",
        "tone": "",
        "rgb": [237, 201, 175],
        "hsl": [25.2, 63.3, 80.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#696969",
        "fg": "#FFFFFF",
        "name": "Dim gray",
        "kebab": "dim-gray",
        "tone": "",
        "rgb": [105, 105, 105],
        "hsl": [0, 0, 41.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#1E90FF",
        "fg": "#FFFFFF",
        "name": "Dodger blue",
        "kebab": "dodger-blue",
        "tone": "",
        "rgb": [30, 144, 255],
        "hsl": [209.6, 100, 55.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#D71868",
        "fg": "#FFFFFF",
        "name": "Dogwood rose",
        "kebab": "dogwood-rose",
        "tone": "",
        "rgb": [215, 24, 104],
        "hsl": [334.9, 79.9, 46.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#85BB65",
        "fg": "#000000",
        "name": "Dollar bill",
        "kebab": "dollar-bill",
        "tone": "",
        "rgb": [133, 187, 101],
        "hsl": [97.7, 38.7, 56.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#967117",
        "fg": "#FFFFFF",
        "name": "Drab",
        "kebab": "drab",
        "tone": "",
        "rgb": [150, 113, 23],
        "hsl": [42.5, 73.4, 33.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#00009C",
        "fg": "#FFFFFF",
        "name": "Duke blue",
        "kebab": "duke-blue",
        "tone": "",
        "rgb": [0, 0, 156],
        "hsl": [240, 100, 30.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E1A95F",
        "fg": "#000000",
        "name": "Earth yellow",
        "kebab": "earth-yellow",
        "tone": "",
        "rgb": [225, 169, 95],
        "hsl": [34.2, 68.4, 62.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#C2B280",
        "fg": "#000000",
        "name": "Ecru",
        "kebab": "ecru",
        "tone": "",
        "rgb": [194, 178, 128],
        "hsl": [45.5, 35.1, 63.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#614051",
        "fg": "#FFFFFF",
        "name": "Eggplant",
        "kebab": "eggplant",
        "tone": "",
        "rgb": [97, 64, 81],
        "hsl": [329.1, 20.5, 31.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F0EAD6",
        "fg": "#000000",
        "name": "Eggshell",
        "kebab": "eggshell",
        "tone": "",
        "rgb": [240, 234, 214],
        "hsl": [46.2, 46.4, 89],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#1034A6",
        "fg": "#FFFFFF",
        "name": "Egyptian blue",
        "kebab": "egyptian-blue",
        "tone": "",
        "rgb": [16, 52, 166],
        "hsl": [225.6, 82.4, 35.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#7DF9FF",
        "fg": "#000000",
        "name": "Electric blue",
        "kebab": "electric-blue",
        "tone": "",
        "rgb": [125, 249, 255],
        "hsl": [182.8, 100, 74.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF003F",
        "fg": "#FFFFFF",
        "name": "Electric crimson",
        "kebab": "electric-crimson",
        "tone": "",
        "rgb": [255, 0, 63],
        "hsl": [345.2, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#00FFFF",
        "fg": "#000000",
        "name": "Electric cyan",
        "kebab": "electric-cyan",
        "tone": "",
        "rgb": [0, 255, 255],
        "hsl": [180, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#00FF00",
        "fg": "#000000",
        "name": "Electric green",
        "kebab": "electric-green",
        "tone": "",
        "rgb": [0, 255, 0],
        "hsl": [120, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#6F00FF",
        "fg": "#FFFFFF",
        "name": "Electric indigo",
        "kebab": "electric-indigo",
        "tone": "",
        "rgb": [111, 0, 255],
        "hsl": [266.1, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F4BBFF",
        "fg": "#000000",
        "name": "Electric lavender",
        "kebab": "electric-lavender",
        "tone": "",
        "rgb": [244, 187, 255],
        "hsl": [290.3, 100, 86.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#CCFF00",
        "fg": "#000000",
        "name": "Electric lime",
        "kebab": "electric-lime",
        "tone": "",
        "rgb": [204, 255, 0],
        "hsl": [72, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#BF00FF",
        "fg": "#FFFFFF",
        "name": "Electric purple",
        "kebab": "electric-purple",
        "tone": "",
        "rgb": [191, 0, 255],
        "hsl": [284.9, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#3F00FF",
        "fg": "#FFFFFF",
        "name": "Electric ultramarine",
        "kebab": "electric-ultramarine",
        "tone": "",
        "rgb": [63, 0, 255],
        "hsl": [254.8, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#8F00FF",
        "fg": "#FFFFFF",
        "name": "Electric violet",
        "kebab": "electric-violet",
        "tone": "",
        "rgb": [143, 0, 255],
        "hsl": [273.6, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFFF00",
        "fg": "#000000",
        "name": "Electric yellow",
        "kebab": "electric-yellow",
        "tone": "",
        "rgb": [255, 255, 0],
        "hsl": [60, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#50C878",
        "fg": "#000000",
        "name": "Emerald",
        "kebab": "emerald",
        "tone": "",
        "rgb": [80, 200, 120],
        "hsl": [140, 52.2, 54.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#96C8A2",
        "fg": "#000000",
        "name": "Eton blue",
        "kebab": "eton-blue",
        "tone": "",
        "rgb": [150, 200, 162],
        "hsl": [134.4, 31.3, 68.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#C19A6B",
        "fg": "#000000",
        "name": "Fallow",
        "kebab": "fallow",
        "tone": "",
        "rgb": [193, 154, 107],
        "hsl": [32.8, 41, 58.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#801818",
        "fg": "#FFFFFF",
        "name": "Falu red",
        "kebab": "falu-red",
        "tone": "",
        "rgb": [128, 24, 24],
        "hsl": [0, 68.4, 29.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF00FF",
        "fg": "#FFFFFF",
        "name": "Famous",
        "kebab": "famous",
        "tone": "",
        "rgb": [255, 0, 255],
        "hsl": [300, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#B53389",
        "fg": "#FFFFFF",
        "name": "Fandango",
        "kebab": "fandango",
        "tone": "",
        "rgb": [181, 51, 137],
        "hsl": [320.3, 56, 45.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F400A1",
        "fg": "#FFFFFF",
        "name": "Fashion fuchsia",
        "kebab": "fashion-fuchsia",
        "tone": "",
        "rgb": [244, 0, 161],
        "hsl": [320.4, 100, 47.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E5AA70",
        "fg": "#000000",
        "name": "Fawn",
        "kebab": "fawn",
        "tone": "",
        "rgb": [229, 170, 112],
        "hsl": [29.7, 69.2, 66.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#4D5D53",
        "fg": "#FFFFFF",
        "name": "Feldgrau",
        "kebab": "feldgrau",
        "tone": "",
        "rgb": [77, 93, 83],
        "hsl": [142.5, 9.4, 33.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#71BC78",
        "fg": "#000000",
        "name": "Fern",
        "kebab": "fern",
        "tone": "",
        "rgb": [113, 188, 120],
        "hsl": [125.6, 35.9, 59],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#4F7942",
        "fg": "#FFFFFF",
        "name": "Fern green",
        "kebab": "fern-green",
        "tone": "",
        "rgb": [79, 121, 66],
        "hsl": [105.8, 29.4, 36.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF2800",
        "fg": "#FFFFFF",
        "name": "Ferrari Red",
        "kebab": "ferrari-red",
        "tone": "",
        "rgb": [255, 40, 0],
        "hsl": [9.4, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#6C541E",
        "fg": "#FFFFFF",
        "name": "Field drab",
        "kebab": "field-drab",
        "tone": "",
        "rgb": [108, 84, 30],
        "hsl": [41.5, 56.5, 27.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#CE2029",
        "fg": "#FFFFFF",
        "name": "Fire engine red",
        "kebab": "fire-engine-red",
        "tone": "",
        "rgb": [206, 32, 41],
        "hsl": [356.9, 73.1, 46.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#B22222",
        "fg": "#FFFFFF",
        "name": "Firebrick",
        "kebab": "firebrick",
        "tone": "",
        "rgb": [178, 34, 34],
        "hsl": [0, 67.9, 41.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E25822",
        "fg": "#FFFFFF",
        "name": "Flame",
        "kebab": "flame",
        "tone": "",
        "rgb": [226, 88, 34],
        "hsl": [16.9, 76.8, 51],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FC8EAC",
        "fg": "#000000",
        "name": "Flamingo pink",
        "kebab": "flamingo-pink",
        "tone": "",
        "rgb": [252, 142, 172],
        "hsl": [343.6, 94.8, 77.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F7E98E",
        "fg": "#000000",
        "name": "Flavescent",
        "kebab": "flavescent",
        "tone": "",
        "rgb": [247, 233, 142],
        "hsl": [52, 86.8, 76.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#EEDC82",
        "fg": "#000000",
        "name": "Flax",
        "kebab": "flax",
        "tone": "",
        "rgb": [238, 220, 130],
        "hsl": [50, 76.1, 72.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFFAF0",
        "fg": "#000000",
        "name": "Floral white",
        "kebab": "floral-white",
        "tone": "",
        "rgb": [255, 250, 240],
        "hsl": [40, 100, 97.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFBF00",
        "fg": "#000000",
        "name": "Fluorescent orange",
        "kebab": "fluorescent-orange",
        "tone": "",
        "rgb": [255, 191, 0],
        "hsl": [44.9, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF1493",
        "fg": "#FFFFFF",
        "name": "Fluorescent pink",
        "kebab": "fluorescent-pink",
        "tone": "",
        "rgb": [255, 20, 147],
        "hsl": [327.6, 100, 53.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#CCFF00",
        "fg": "#000000",
        "name": "Fluorescent yellow",
        "kebab": "fluorescent-yellow",
        "tone": "",
        "rgb": [204, 255, 0],
        "hsl": [72, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF004F",
        "fg": "#FFFFFF",
        "name": "Folly",
        "kebab": "folly",
        "tone": "",
        "rgb": [255, 0, 79],
        "hsl": [341.4, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#228B22",
        "fg": "#FFFFFF",
        "name": "Forest green",
        "kebab": "forest-green",
        "tone": "",
        "rgb": [34, 139, 34],
        "hsl": [120, 60.7, 33.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#A67B5B",
        "fg": "#000000",
        "name": "French beige",
        "kebab": "french-beige",
        "tone": "",
        "rgb": [166, 123, 91],
        "hsl": [25.6, 29.6, 50.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#0072BB",
        "fg": "#FFFFFF",
        "name": "French blue",
        "kebab": "french-blue",
        "tone": "",
        "rgb": [0, 114, 187],
        "hsl": [203.4, 100, 36.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#86608E",
        "fg": "#FFFFFF",
        "name": "French lilac",
        "kebab": "french-lilac",
        "tone": "",
        "rgb": [134, 96, 142],
        "hsl": [289.6, 19.3, 46.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F64A8A",
        "fg": "#000000",
        "name": "French rose",
        "kebab": "french-rose",
        "tone": "",
        "rgb": [246, 74, 138],
        "hsl": [337.7, 90.5, 62.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF00FF",
        "fg": "#FFFFFF",
        "name": "Fuchsia",
        "kebab": "fuchsia",
        "tone": "",
        "rgb": [255, 0, 255],
        "hsl": [300, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF77FF",
        "fg": "#000000",
        "name": "Fuchsia pink",
        "kebab": "fuchsia-pink",
        "tone": "",
        "rgb": [255, 119, 255],
        "hsl": [300, 100, 73.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E48400",
        "fg": "#000000",
        "name": "Fulvous",
        "kebab": "fulvous",
        "tone": "",
        "rgb": [228, 132, 0],
        "hsl": [34.7, 100, 44.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#CC6666",
        "fg": "#000000",
        "name": "Fuzzy Wuzzy",
        "kebab": "fuzzy-wuzzy",
        "tone": "",
        "rgb": [204, 102, 102],
        "hsl": [0, 50, 60],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#DCDCDC",
        "fg": "#000000",
        "name": "Gainsboro",
        "kebab": "gainsboro",
        "tone": "",
        "rgb": [220, 220, 220],
        "hsl": [0, 0, 86.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E49B0F",
        "fg": "#000000",
        "name": "Gamboge",
        "kebab": "gamboge",
        "tone": "",
        "rgb": [228, 155, 15],
        "hsl": [39.4, 87.7, 47.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F8F8FF",
        "fg": "#000000",
        "name": "Ghost white",
        "kebab": "ghost-white",
        "tone": "",
        "rgb": [248, 248, 255],
        "hsl": [240, 100, 98.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#B06500",
        "fg": "#FFFFFF",
        "name": "Ginger",
        "kebab": "ginger",
        "tone": "",
        "rgb": [176, 101, 0],
        "hsl": [34.4, 100, 34.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#6082B6",
        "fg": "#FFFFFF",
        "name": "Glaucous",
        "kebab": "glaucous",
        "tone": "",
        "rgb": [96, 130, 182],
        "hsl": [216.3, 37.1, 54.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E6E8FA",
        "fg": "#000000",
        "name": "Glitter",
        "kebab": "glitter",
        "tone": "",
        "rgb": [230, 232, 250],
        "hsl": [234, 66.7, 94.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFD700",
        "fg": "#000000",
        "name": "Gold",
        "kebab": "gold",
        "tone": "",
        "rgb": [255, 215, 0],
        "hsl": [50.6, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#996515",
        "fg": "#FFFFFF",
        "name": "Golden brown",
        "kebab": "golden-brown",
        "tone": "",
        "rgb": [153, 101, 21],
        "hsl": [36.4, 75.9, 34.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FCC200",
        "fg": "#000000",
        "name": "Golden poppy",
        "kebab": "golden-poppy",
        "tone": "",
        "rgb": [252, 194, 0],
        "hsl": [46.2, 100, 49.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFDF00",
        "fg": "#000000",
        "name": "Golden yellow",
        "kebab": "golden-yellow",
        "tone": "",
        "rgb": [255, 223, 0],
        "hsl": [52.5, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#DAA520",
        "fg": "#000000",
        "name": "Goldenrod",
        "kebab": "goldenrod",
        "tone": "",
        "rgb": [218, 165, 32],
        "hsl": [42.9, 74.4, 49],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#A8E4A0",
        "fg": "#000000",
        "name": "Granny Smith Apple",
        "kebab": "granny-smith-apple",
        "tone": "",
        "rgb": [168, 228, 160],
        "hsl": [112.9, 55.7, 76.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#808080",
        "fg": "#FFFFFF",
        "name": "Gray",
        "kebab": "gray",
        "tone": "",
        "rgb": [128, 128, 128],
        "hsl": [0, 0, 50.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#465945",
        "fg": "#FFFFFF",
        "name": "Gray asparagus",
        "kebab": "gray-asparagus",
        "tone": "",
        "rgb": [70, 89, 69],
        "hsl": [117, 12.7, 31],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#00FF00",
        "fg": "#000000",
        "name": "Green",
        "kebab": "green",
        "tone": "",
        "rgb": [0, 255, 0],
        "hsl": [120, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#1164B4",
        "fg": "#FFFFFF",
        "name": "Green Blue",
        "kebab": "green-blue",
        "tone": "",
        "rgb": [17, 100, 180],
        "hsl": [209.4, 82.7, 38.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#ADFF2F",
        "fg": "#000000",
        "name": "Green yellow",
        "kebab": "green-yellow",
        "tone": "",
        "rgb": [173, 255, 47],
        "hsl": [83.7, 100, 59.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#A99A86",
        "fg": "#000000",
        "name": "Grullo",
        "kebab": "grullo",
        "tone": "",
        "rgb": [169, 154, 134],
        "hsl": [34.3, 16.9, 59.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#00FF7F",
        "fg": "#000000",
        "name": "Guppie green",
        "kebab": "guppie-green",
        "tone": "",
        "rgb": [0, 255, 127],
        "hsl": [149.9, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#663854",
        "fg": "#FFFFFF",
        "name": "Halayà úbe",
        "kebab": "halay-be",
        "tone": "",
        "rgb": [102, 56, 84],
        "hsl": [323.5, 29.1, 31],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#446CCF",
        "fg": "#FFFFFF",
        "name": "Han blue",
        "kebab": "han-blue",
        "tone": "",
        "rgb": [68, 108, 207],
        "hsl": [222.7, 59.1, 53.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#5218FA",
        "fg": "#FFFFFF",
        "name": "Han purple",
        "kebab": "han-purple",
        "tone": "",
        "rgb": [82, 24, 250],
        "hsl": [255.4, 95.8, 53.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E9D66B",
        "fg": "#000000",
        "name": "Hansa yellow",
        "kebab": "hansa-yellow",
        "tone": "",
        "rgb": [233, 214, 107],
        "hsl": [51, 74.1, 66.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#3FFF00",
        "fg": "#000000",
        "name": "Harlequin",
        "kebab": "harlequin",
        "tone": "",
        "rgb": [63, 255, 0],
        "hsl": [105.2, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#C90016",
        "fg": "#FFFFFF",
        "name": "Harvard crimson",
        "kebab": "harvard-crimson",
        "tone": "",
        "rgb": [201, 0, 22],
        "hsl": [353.4, 100, 39.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#DA9100",
        "fg": "#000000",
        "name": "Harvest Gold",
        "kebab": "harvest-gold",
        "tone": "",
        "rgb": [218, 145, 0],
        "hsl": [39.9, 100, 42.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#808000",
        "fg": "#FFFFFF",
        "name": "Heart Gold",
        "kebab": "heart-gold",
        "tone": "",
        "rgb": [128, 128, 0],
        "hsl": [60, 100, 25.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#DF73FF",
        "fg": "#000000",
        "name": "Heliotrope",
        "kebab": "heliotrope",
        "tone": "",
        "rgb": [223, 115, 255],
        "hsl": [286.3, 100, 72.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F400A1",
        "fg": "#FFFFFF",
        "name": "Hollywood cerise",
        "kebab": "hollywood-cerise",
        "tone": "",
        "rgb": [244, 0, 161],
        "hsl": [320.4, 100, 47.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F0FFF0",
        "fg": "#000000",
        "name": "Honeydew",
        "kebab": "honeydew",
        "tone": "",
        "rgb": [240, 255, 240],
        "hsl": [120, 100, 97.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#49796B",
        "fg": "#FFFFFF",
        "name": "Hooker green",
        "kebab": "hooker-green",
        "tone": "",
        "rgb": [73, 121, 107],
        "hsl": [162.5, 24.7, 38],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF1DCE",
        "fg": "#FFFFFF",
        "name": "Hot magenta",
        "kebab": "hot-magenta",
        "tone": "",
        "rgb": [255, 29, 206],
        "hsl": [313, 100, 55.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF69B4",
        "fg": "#000000",
        "name": "Hot pink",
        "kebab": "hot-pink",
        "tone": "",
        "rgb": [255, 105, 180],
        "hsl": [330, 100, 70.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#355E3B",
        "fg": "#FFFFFF",
        "name": "Hunter green",
        "kebab": "hunter-green",
        "tone": "",
        "rgb": [53, 94, 59],
        "hsl": [128.8, 27.9, 28.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FCF75E",
        "fg": "#000000",
        "name": "Icterine",
        "kebab": "icterine",
        "tone": "",
        "rgb": [252, 247, 94],
        "hsl": [58.1, 96.3, 67.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#B2EC5D",
        "fg": "#000000",
        "name": "Inchworm",
        "kebab": "inchworm",
        "tone": "",
        "rgb": [178, 236, 93],
        "hsl": [84.3, 79, 64.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#138808",
        "fg": "#FFFFFF",
        "name": "India green",
        "kebab": "india-green",
        "tone": "",
        "rgb": [19, 136, 8],
        "hsl": [114.8, 88.9, 28.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#CD5C5C",
        "fg": "#FFFFFF",
        "name": "Indian red",
        "kebab": "indian-red",
        "tone": "",
        "rgb": [205, 92, 92],
        "hsl": [0, 53.1, 58.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E3A857",
        "fg": "#000000",
        "name": "Indian yellow",
        "kebab": "indian-yellow",
        "tone": "",
        "rgb": [227, 168, 87],
        "hsl": [34.7, 71.4, 61.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#4B0082",
        "fg": "#FFFFFF",
        "name": "Indigo",
        "kebab": "indigo",
        "tone": "",
        "rgb": [75, 0, 130],
        "hsl": [274.6, 100, 25.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#002FA7",
        "fg": "#FFFFFF",
        "name": "International Klein Blue",
        "kebab": "international-klein-blue",
        "tone": "",
        "rgb": [0, 47, 167],
        "hsl": [223.1, 100, 32.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF4F00",
        "fg": "#FFFFFF",
        "name": "International orange",
        "kebab": "international-orange",
        "tone": "",
        "rgb": [255, 79, 0],
        "hsl": [18.6, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#5A4FCF",
        "fg": "#FFFFFF",
        "name": "Iris",
        "kebab": "iris",
        "tone": "",
        "rgb": [90, 79, 207],
        "hsl": [245.2, 57.1, 56.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F4F0EC",
        "fg": "#000000",
        "name": "Isabelline",
        "kebab": "isabelline",
        "tone": "",
        "rgb": [244, 240, 236],
        "hsl": [30, 26.7, 94.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#009000",
        "fg": "#FFFFFF",
        "name": "Islamic green",
        "kebab": "islamic-green",
        "tone": "",
        "rgb": [0, 144, 0],
        "hsl": [120, 100, 28.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFFFF0",
        "fg": "#000000",
        "name": "Ivory",
        "kebab": "ivory",
        "tone": "",
        "rgb": [255, 255, 240],
        "hsl": [60, 100, 97.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#00A86B",
        "fg": "#FFFFFF",
        "name": "Jade",
        "kebab": "jade",
        "tone": "",
        "rgb": [0, 168, 107],
        "hsl": [158.2, 100, 32.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F8DE7E",
        "fg": "#000000",
        "name": "Jasmine",
        "kebab": "jasmine",
        "tone": "",
        "rgb": [248, 222, 126],
        "hsl": [47.2, 89.7, 73.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#D73B3E",
        "fg": "#FFFFFF",
        "name": "Jasper",
        "kebab": "jasper",
        "tone": "",
        "rgb": [215, 59, 62],
        "hsl": [358.8, 66.1, 53.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#A50B5E",
        "fg": "#FFFFFF",
        "name": "Jazzberry jam",
        "kebab": "jazzberry-jam",
        "tone": "",
        "rgb": [165, 11, 94],
        "hsl": [327.7, 87.5, 34.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FADA5E",
        "fg": "#000000",
        "name": "Jonquil",
        "kebab": "jonquil",
        "tone": "",
        "rgb": [250, 218, 94],
        "hsl": [47.7, 94, 67.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#BDDA57",
        "fg": "#000000",
        "name": "June bud",
        "kebab": "june-bud",
        "tone": "",
        "rgb": [189, 218, 87],
        "hsl": [73.3, 63.9, 59.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#29AB87",
        "fg": "#FFFFFF",
        "name": "Jungle green",
        "kebab": "jungle-green",
        "tone": "",
        "rgb": [41, 171, 135],
        "hsl": [163.4, 61.3, 41.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E8000D",
        "fg": "#FFFFFF",
        "name": "KU Crimson",
        "kebab": "ku-crimson",
        "tone": "",
        "rgb": [232, 0, 13],
        "hsl": [356.6, 100, 45.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#4CBB17",
        "fg": "#000000",
        "name": "Kelly green",
        "kebab": "kelly-green",
        "tone": "",
        "rgb": [76, 187, 23],
        "hsl": [100.6, 78.1, 41.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#C3B091",
        "fg": "#000000",
        "name": "Khaki",
        "kebab": "khaki",
        "tone": "",
        "rgb": [195, 176, 145],
        "hsl": [37.2, 29.4, 66.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#087830",
        "fg": "#FFFFFF",
        "name": "La Salle Green",
        "kebab": "la-salle-green",
        "tone": "",
        "rgb": [8, 120, 48],
        "hsl": [141.4, 87.5, 25.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#D6CADD",
        "fg": "#000000",
        "name": "Languid lavender",
        "kebab": "languid-lavender",
        "tone": "",
        "rgb": [214, 202, 221],
        "hsl": [277.9, 21.8, 82.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#26619C",
        "fg": "#FFFFFF",
        "name": "Lapis lazuli",
        "kebab": "lapis-lazuli",
        "tone": "",
        "rgb": [38, 97, 156],
        "hsl": [210, 60.8, 38],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FEFE22",
        "fg": "#000000",
        "name": "Laser Lemon",
        "kebab": "laser-lemon",
        "tone": "",
        "rgb": [254, 254, 34],
        "hsl": [60, 99.1, 56.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#A9BA9D",
        "fg": "#000000",
        "name": "Laurel green",
        "kebab": "laurel-green",
        "tone": "",
        "rgb": [169, 186, 157],
        "hsl": [95.2, 17.4, 67.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#CF1020",
        "fg": "#FFFFFF",
        "name": "Lava",
        "kebab": "lava",
        "tone": "",
        "rgb": [207, 16, 32],
        "hsl": [355, 85.7, 43.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E6E6FA",
        "fg": "#000000",
        "name": "Lavender",
        "kebab": "lavender",
        "tone": "",
        "rgb": [230, 230, 250],
        "hsl": [240, 66.7, 94.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#CCCCFF",
        "fg": "#000000",
        "name": "Lavender blue",
        "kebab": "lavender-blue",
        "tone": "",
        "rgb": [204, 204, 255],
        "hsl": [240, 100, 90],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFF0F5",
        "fg": "#000000",
        "name": "Lavender blush",
        "kebab": "lavender-blush",
        "tone": "",
        "rgb": [255, 240, 245],
        "hsl": [340, 100, 97.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#C4C3D0",
        "fg": "#000000",
        "name": "Lavender gray",
        "kebab": "lavender-gray",
        "tone": "",
        "rgb": [196, 195, 208],
        "hsl": [244.6, 12.1, 79],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#9457EB",
        "fg": "#FFFFFF",
        "name": "Lavender indigo",
        "kebab": "lavender-indigo",
        "tone": "",
        "rgb": [148, 87, 235],
        "hsl": [264.7, 78.7, 63.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#EE82EE",
        "fg": "#000000",
        "name": "Lavender magenta",
        "kebab": "lavender-magenta",
        "tone": "",
        "rgb": [238, 130, 238],
        "hsl": [300, 76.1, 72.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E6E6FA",
        "fg": "#000000",
        "name": "Lavender mist",
        "kebab": "lavender-mist",
        "tone": "",
        "rgb": [230, 230, 250],
        "hsl": [240, 66.7, 94.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FBAED2",
        "fg": "#000000",
        "name": "Lavender pink",
        "kebab": "lavender-pink",
        "tone": "",
        "rgb": [251, 174, 210],
        "hsl": [331.9, 90.6, 83.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#967BB6",
        "fg": "#000000",
        "name": "Lavender purple",
        "kebab": "lavender-purple",
        "tone": "",
        "rgb": [150, 123, 182],
        "hsl": [267.5, 28.8, 59.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FBA0E3",
        "fg": "#000000",
        "name": "Lavender rose",
        "kebab": "lavender-rose",
        "tone": "",
        "rgb": [251, 160, 227],
        "hsl": [315.8, 91.9, 80.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#7CFC00",
        "fg": "#000000",
        "name": "Lawn green",
        "kebab": "lawn-green",
        "tone": "",
        "rgb": [124, 252, 0],
        "hsl": [90.5, 100, 49.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFF700",
        "fg": "#000000",
        "name": "Lemon",
        "kebab": "lemon",
        "tone": "",
        "rgb": [255, 247, 0],
        "hsl": [58.1, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFF44F",
        "fg": "#000000",
        "name": "Lemon Yellow",
        "kebab": "lemon-yellow",
        "tone": "",
        "rgb": [255, 244, 79],
        "hsl": [56.3, 100, 65.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFFACD",
        "fg": "#000000",
        "name": "Lemon chiffon",
        "kebab": "lemon-chiffon",
        "tone": "",
        "rgb": [255, 250, 205],
        "hsl": [54, 100, 90.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#BFFF00",
        "fg": "#000000",
        "name": "Lemon lime",
        "kebab": "lemon-lime",
        "tone": "",
        "rgb": [191, 255, 0],
        "hsl": [75.1, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F56991",
        "fg": "#000000",
        "name": "Light Crimson",
        "kebab": "light-crimson",
        "tone": "",
        "rgb": [245, 105, 145],
        "hsl": [342.9, 87.5, 68.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E68FAC",
        "fg": "#000000",
        "name": "Light Thulian pink",
        "kebab": "light-thulian-pink",
        "tone": "",
        "rgb": [230, 143, 172],
        "hsl": [340, 63.5, 73.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FDD5B1",
        "fg": "#000000",
        "name": "Light apricot",
        "kebab": "light-apricot",
        "tone": "",
        "rgb": [253, 213, 177],
        "hsl": [28.4, 95, 84.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#ADD8E6",
        "fg": "#000000",
        "name": "Light blue",
        "kebab": "light-blue",
        "tone": "",
        "rgb": [173, 216, 230],
        "hsl": [194.7, 53.3, 79],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#B5651D",
        "fg": "#FFFFFF",
        "name": "Light brown",
        "kebab": "light-brown",
        "tone": "",
        "rgb": [181, 101, 29],
        "hsl": [28.4, 72.4, 41.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E66771",
        "fg": "#000000",
        "name": "Light carmine pink",
        "kebab": "light-carmine-pink",
        "tone": "",
        "rgb": [230, 103, 113],
        "hsl": [355.3, 71.8, 65.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F08080",
        "fg": "#000000",
        "name": "Light coral",
        "kebab": "light-coral",
        "tone": "",
        "rgb": [240, 128, 128],
        "hsl": [0, 78.9, 72.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#93CCEA",
        "fg": "#000000",
        "name": "Light cornflower blue",
        "kebab": "light-cornflower-blue",
        "tone": "",
        "rgb": [147, 204, 234],
        "hsl": [200.7, 67.4, 74.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E0FFFF",
        "fg": "#000000",
        "name": "Light cyan",
        "kebab": "light-cyan",
        "tone": "",
        "rgb": [224, 255, 255],
        "hsl": [180, 100, 93.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F984EF",
        "fg": "#000000",
        "name": "Light fuchsia pink",
        "kebab": "light-fuchsia-pink",
        "tone": "",
        "rgb": [249, 132, 239],
        "hsl": [305.1, 90.7, 74.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FAFAD2",
        "fg": "#000000",
        "name": "Light goldenrod yellow",
        "kebab": "light-goldenrod-yellow",
        "tone": "",
        "rgb": [250, 250, 210],
        "hsl": [60, 80, 90.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#D3D3D3",
        "fg": "#000000",
        "name": "Light gray",
        "kebab": "light-gray",
        "tone": "",
        "rgb": [211, 211, 211],
        "hsl": [0, 0, 82.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#90EE90",
        "fg": "#000000",
        "name": "Light green",
        "kebab": "light-green",
        "tone": "",
        "rgb": [144, 238, 144],
        "hsl": [120, 73.4, 74.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F0E68C",
        "fg": "#000000",
        "name": "Light khaki",
        "kebab": "light-khaki",
        "tone": "",
        "rgb": [240, 230, 140],
        "hsl": [54, 76.9, 74.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#B19CD9",
        "fg": "#000000",
        "name": "Light pastel purple",
        "kebab": "light-pastel-purple",
        "tone": "",
        "rgb": [177, 156, 217],
        "hsl": [260.7, 44.5, 73.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFB6C1",
        "fg": "#000000",
        "name": "Light pink",
        "kebab": "light-pink",
        "tone": "",
        "rgb": [255, 182, 193],
        "hsl": [351, 100, 85.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFA07A",
        "fg": "#000000",
        "name": "Light salmon",
        "kebab": "light-salmon",
        "tone": "",
        "rgb": [255, 160, 122],
        "hsl": [17.1, 100, 73.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF9999",
        "fg": "#000000",
        "name": "Light salmon pink",
        "kebab": "light-salmon-pink",
        "tone": "",
        "rgb": [255, 153, 153],
        "hsl": [0, 100, 80],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#20B2AA",
        "fg": "#000000",
        "name": "Light sea green",
        "kebab": "light-sea-green",
        "tone": "",
        "rgb": [32, 178, 170],
        "hsl": [176.7, 69.5, 41.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#87CEFA",
        "fg": "#000000",
        "name": "Light sky blue",
        "kebab": "light-sky-blue",
        "tone": "",
        "rgb": [135, 206, 250],
        "hsl": [203, 92, 75.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#778899",
        "fg": "#000000",
        "name": "Light slate gray",
        "kebab": "light-slate-gray",
        "tone": "",
        "rgb": [119, 136, 153],
        "hsl": [210, 14.3, 53.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#B38B6D",
        "fg": "#000000",
        "name": "Light taupe",
        "kebab": "light-taupe",
        "tone": "",
        "rgb": [179, 139, 109],
        "hsl": [25.7, 31.5, 56.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFFFED",
        "fg": "#000000",
        "name": "Light yellow",
        "kebab": "light-yellow",
        "tone": "",
        "rgb": [255, 255, 237],
        "hsl": [60, 100, 96.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#C8A2C8",
        "fg": "#000000",
        "name": "Lilac",
        "kebab": "lilac",
        "tone": "",
        "rgb": [200, 162, 200],
        "hsl": [300, 25.7, 71],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#BFFF00",
        "fg": "#000000",
        "name": "Lime",
        "kebab": "lime",
        "tone": "",
        "rgb": [191, 255, 0],
        "hsl": [75.1, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#32CD32",
        "fg": "#000000",
        "name": "Lime green",
        "kebab": "lime-green",
        "tone": "",
        "rgb": [50, 205, 50],
        "hsl": [120, 60.8, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#195905",
        "fg": "#FFFFFF",
        "name": "Lincoln green",
        "kebab": "lincoln-green",
        "tone": "",
        "rgb": [25, 89, 5],
        "hsl": [105.7, 89.4, 18.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FAF0E6",
        "fg": "#000000",
        "name": "Linen",
        "kebab": "linen",
        "tone": "",
        "rgb": [250, 240, 230],
        "hsl": [30, 66.7, 94.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#C19A6B",
        "fg": "#000000",
        "name": "Lion",
        "kebab": "lion",
        "tone": "",
        "rgb": [193, 154, 107],
        "hsl": [32.8, 41, 58.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#534B4F",
        "fg": "#FFFFFF",
        "name": "Liver",
        "kebab": "liver",
        "tone": "",
        "rgb": [83, 75, 79],
        "hsl": [330, 5.1, 31],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E62020",
        "fg": "#FFFFFF",
        "name": "Lust",
        "kebab": "lust",
        "tone": "",
        "rgb": [230, 32, 32],
        "hsl": [0, 79.8, 51.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#18453B",
        "fg": "#FFFFFF",
        "name": "MSU Green",
        "kebab": "msu-green",
        "tone": "",
        "rgb": [24, 69, 59],
        "hsl": [166.7, 48.4, 18.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFBD88",
        "fg": "#000000",
        "name": "Macaroni and Cheese",
        "kebab": "macaroni-and-cheese",
        "tone": "",
        "rgb": [255, 189, 136],
        "hsl": [26.7, 100, 76.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF00FF",
        "fg": "#FFFFFF",
        "name": "Magenta",
        "kebab": "magenta",
        "tone": "",
        "rgb": [255, 0, 255],
        "hsl": [300, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#AAF0D1",
        "fg": "#000000",
        "name": "Magic mint",
        "kebab": "magic-mint",
        "tone": "",
        "rgb": [170, 240, 209],
        "hsl": [153.4, 70, 80.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F8F4FF",
        "fg": "#000000",
        "name": "Magnolia",
        "kebab": "magnolia",
        "tone": "",
        "rgb": [248, 244, 255],
        "hsl": [261.8, 100, 97.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#C04000",
        "fg": "#FFFFFF",
        "name": "Mahogany",
        "kebab": "mahogany",
        "tone": "",
        "rgb": [192, 64, 0],
        "hsl": [20, 100, 37.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FBEC5D",
        "fg": "#000000",
        "name": "Maize",
        "kebab": "maize",
        "tone": "",
        "rgb": [251, 236, 93],
        "hsl": [54.3, 95.2, 67.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#6050DC",
        "fg": "#FFFFFF",
        "name": "Majorelle Blue",
        "kebab": "majorelle-blue",
        "tone": "",
        "rgb": [96, 80, 220],
        "hsl": [246.9, 66.7, 58.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#0BDA51",
        "fg": "#000000",
        "name": "Malachite",
        "kebab": "malachite",
        "tone": "",
        "rgb": [11, 218, 81],
        "hsl": [140.3, 90.4, 44.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#979AAA",
        "fg": "#000000",
        "name": "Manatee",
        "kebab": "manatee",
        "tone": "",
        "rgb": [151, 154, 170],
        "hsl": [230.5, 10.1, 62.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF8243",
        "fg": "#000000",
        "name": "Mango Tango",
        "kebab": "mango-tango",
        "tone": "",
        "rgb": [255, 130, 67],
        "hsl": [20.1, 100, 63.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#74C365",
        "fg": "#000000",
        "name": "Mantis",
        "kebab": "mantis",
        "tone": "",
        "rgb": [116, 195, 101],
        "hsl": [110.4, 43.9, 58],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#800000",
        "fg": "#FFFFFF",
        "name": "Maroon",
        "kebab": "maroon",
        "tone": "",
        "rgb": [128, 0, 0],
        "hsl": [0, 100, 25.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E0B0FF",
        "fg": "#000000",
        "name": "Mauve",
        "kebab": "mauve",
        "tone": "",
        "rgb": [224, 176, 255],
        "hsl": [276.5, 100, 84.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#915F6D",
        "fg": "#FFFFFF",
        "name": "Mauve taupe",
        "kebab": "mauve-taupe",
        "tone": "",
        "rgb": [145, 95, 109],
        "hsl": [343.2, 20.8, 47.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#EF98AA",
        "fg": "#000000",
        "name": "Mauvelous",
        "kebab": "mauvelous",
        "tone": "",
        "rgb": [239, 152, 170],
        "hsl": [347.6, 73.1, 76.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#73C2FB",
        "fg": "#000000",
        "name": "Maya blue",
        "kebab": "maya-blue",
        "tone": "",
        "rgb": [115, 194, 251],
        "hsl": [205.1, 94.4, 71.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E5B73B",
        "fg": "#000000",
        "name": "Meat brown",
        "kebab": "meat-brown",
        "tone": "",
        "rgb": [229, 183, 59],
        "hsl": [43.8, 76.6, 56.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#0067A5",
        "fg": "#FFFFFF",
        "name": "Medium Persian blue",
        "kebab": "medium-persian-blue",
        "tone": "",
        "rgb": [0, 103, 165],
        "hsl": [202.5, 100, 32.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#66DDAA",
        "fg": "#000000",
        "name": "Medium aquamarine",
        "kebab": "medium-aquamarine",
        "tone": "",
        "rgb": [102, 221, 170],
        "hsl": [154.3, 63.6, 63.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#0000CD",
        "fg": "#FFFFFF",
        "name": "Medium blue",
        "kebab": "medium-blue",
        "tone": "",
        "rgb": [0, 0, 205],
        "hsl": [240, 100, 40.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E2062C",
        "fg": "#FFFFFF",
        "name": "Medium candy apple red",
        "kebab": "medium-candy-apple-red",
        "tone": "",
        "rgb": [226, 6, 44],
        "hsl": [349.6, 94.8, 45.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#AF4035",
        "fg": "#FFFFFF",
        "name": "Medium carmine",
        "kebab": "medium-carmine",
        "tone": "",
        "rgb": [175, 64, 53],
        "hsl": [5.4, 53.5, 44.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F3E5AB",
        "fg": "#000000",
        "name": "Medium champagne",
        "kebab": "medium-champagne",
        "tone": "",
        "rgb": [243, 229, 171],
        "hsl": [48.3, 75, 81.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#035096",
        "fg": "#FFFFFF",
        "name": "Medium electric blue",
        "kebab": "medium-electric-blue",
        "tone": "",
        "rgb": [3, 80, 150],
        "hsl": [208.6, 96.1, 30],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#1C352D",
        "fg": "#FFFFFF",
        "name": "Medium jungle green",
        "kebab": "medium-jungle-green",
        "tone": "",
        "rgb": [28, 53, 45],
        "hsl": [160.8, 30.9, 15.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#DDA0DD",
        "fg": "#000000",
        "name": "Medium lavender magenta",
        "kebab": "medium-lavender-magenta",
        "tone": "",
        "rgb": [221, 160, 221],
        "hsl": [300, 47.3, 74.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#BA55D3",
        "fg": "#FFFFFF",
        "name": "Medium orchid",
        "kebab": "medium-orchid",
        "tone": "",
        "rgb": [186, 85, 211],
        "hsl": [288.1, 58.9, 58],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#9370DB",
        "fg": "#000000",
        "name": "Medium purple",
        "kebab": "medium-purple",
        "tone": "",
        "rgb": [147, 112, 219],
        "hsl": [259.6, 59.8, 64.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#BB3385",
        "fg": "#FFFFFF",
        "name": "Medium red violet",
        "kebab": "medium-red-violet",
        "tone": "",
        "rgb": [187, 51, 133],
        "hsl": [323.8, 57.1, 46.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#3CB371",
        "fg": "#000000",
        "name": "Medium sea green",
        "kebab": "medium-sea-green",
        "tone": "",
        "rgb": [60, 179, 113],
        "hsl": [146.7, 49.8, 46.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#7B68EE",
        "fg": "#FFFFFF",
        "name": "Medium slate blue",
        "kebab": "medium-slate-blue",
        "tone": "",
        "rgb": [123, 104, 238],
        "hsl": [248.5, 79.8, 67.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#C9DC87",
        "fg": "#000000",
        "name": "Medium spring bud",
        "kebab": "medium-spring-bud",
        "tone": "",
        "rgb": [201, 220, 135],
        "hsl": [73.4, 54.8, 69.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#00FA9A",
        "fg": "#000000",
        "name": "Medium spring green",
        "kebab": "medium-spring-green",
        "tone": "",
        "rgb": [0, 250, 154],
        "hsl": [157, 100, 49],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#674C47",
        "fg": "#FFFFFF",
        "name": "Medium taupe",
        "kebab": "medium-taupe",
        "tone": "",
        "rgb": [103, 76, 71],
        "hsl": [9.4, 18.4, 34.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#0054B4",
        "fg": "#FFFFFF",
        "name": "Medium teal blue",
        "kebab": "medium-teal-blue",
        "tone": "",
        "rgb": [0, 84, 180],
        "hsl": [212, 100, 35.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#48D1CC",
        "fg": "#000000",
        "name": "Medium turquoise",
        "kebab": "medium-turquoise",
        "tone": "",
        "rgb": [72, 209, 204],
        "hsl": [177.8, 59.8, 55.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#C71585",
        "fg": "#FFFFFF",
        "name": "Medium violet red",
        "kebab": "medium-violet-red",
        "tone": "",
        "rgb": [199, 21, 133],
        "hsl": [322.2, 80.9, 43.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FDBCB4",
        "fg": "#000000",
        "name": "Melon",
        "kebab": "melon",
        "tone": "",
        "rgb": [253, 188, 180],
        "hsl": [6.6, 94.8, 84.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#191970",
        "fg": "#FFFFFF",
        "name": "Midnight blue",
        "kebab": "midnight-blue",
        "tone": "",
        "rgb": [25, 25, 112],
        "hsl": [240, 63.5, 26.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#004953",
        "fg": "#FFFFFF",
        "name": "Midnight green",
        "kebab": "midnight-green",
        "tone": "",
        "rgb": [0, 73, 83],
        "hsl": [187.2, 100, 16.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFC40C",
        "fg": "#000000",
        "name": "Mikado yellow",
        "kebab": "mikado-yellow",
        "tone": "",
        "rgb": [255, 196, 12],
        "hsl": [45.4, 100, 52.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#3EB489",
        "fg": "#000000",
        "name": "Mint",
        "kebab": "mint",
        "tone": "",
        "rgb": [62, 180, 137],
        "hsl": [158.1, 48.8, 47.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F5FFFA",
        "fg": "#000000",
        "name": "Mint cream",
        "kebab": "mint-cream",
        "tone": "",
        "rgb": [245, 255, 250],
        "hsl": [150, 100, 98],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#98FF98",
        "fg": "#000000",
        "name": "Mint green",
        "kebab": "mint-green",
        "tone": "",
        "rgb": [152, 255, 152],
        "hsl": [120, 100, 79.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFE4E1",
        "fg": "#000000",
        "name": "Misty rose",
        "kebab": "misty-rose",
        "tone": "",
        "rgb": [255, 228, 225],
        "hsl": [6, 100, 94.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FAEBD7",
        "fg": "#000000",
        "name": "Moccasin",
        "kebab": "moccasin",
        "tone": "",
        "rgb": [250, 235, 215],
        "hsl": [34.3, 77.8, 91.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#967117",
        "fg": "#FFFFFF",
        "name": "Mode beige",
        "kebab": "mode-beige",
        "tone": "",
        "rgb": [150, 113, 23],
        "hsl": [42.5, 73.4, 33.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#73A9C2",
        "fg": "#000000",
        "name": "Moonstone blue",
        "kebab": "moonstone-blue",
        "tone": "",
        "rgb": [115, 169, 194],
        "hsl": [199, 39.3, 60.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#AE0C00",
        "fg": "#FFFFFF",
        "name": "Mordant red 19",
        "kebab": "mordant-red-19",
        "tone": "",
        "rgb": [174, 12, 0],
        "hsl": [4.1, 100, 34.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#ADDFAD",
        "fg": "#000000",
        "name": "Moss green",
        "kebab": "moss-green",
        "tone": "",
        "rgb": [173, 223, 173],
        "hsl": [120, 43.9, 77.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#30BA8F",
        "fg": "#000000",
        "name": "Mountain Meadow",
        "kebab": "mountain-meadow",
        "tone": "",
        "rgb": [48, 186, 143],
        "hsl": [161.3, 59, 45.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#997A8D",
        "fg": "#000000",
        "name": "Mountbatten pink",
        "kebab": "mountbatten-pink",
        "tone": "",
        "rgb": [153, 122, 141],
        "hsl": [323.2, 13.2, 53.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#C54B8C",
        "fg": "#FFFFFF",
        "name": "Mulberry",
        "kebab": "mulberry",
        "tone": "",
        "rgb": [197, 75, 140],
        "hsl": [328, 51.3, 53.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F2F3F4",
        "fg": "#000000",
        "name": "Munsell",
        "kebab": "munsell",
        "tone": "",
        "rgb": [242, 243, 244],
        "hsl": [210, 8.3, 95.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFDB58",
        "fg": "#000000",
        "name": "Mustard",
        "kebab": "mustard",
        "tone": "",
        "rgb": [255, 219, 88],
        "hsl": [47.1, 100, 67.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#21421E",
        "fg": "#FFFFFF",
        "name": "Myrtle",
        "kebab": "myrtle",
        "tone": "",
        "rgb": [33, 66, 30],
        "hsl": [115, 37.5, 18.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F6ADC6",
        "fg": "#000000",
        "name": "Nadeshiko pink",
        "kebab": "nadeshiko-pink",
        "tone": "",
        "rgb": [246, 173, 198],
        "hsl": [339.5, 80.2, 82.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#2A8000",
        "fg": "#FFFFFF",
        "name": "Napier green",
        "kebab": "napier-green",
        "tone": "",
        "rgb": [42, 128, 0],
        "hsl": [100.3, 100, 25.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FADA5E",
        "fg": "#000000",
        "name": "Naples yellow",
        "kebab": "naples-yellow",
        "tone": "",
        "rgb": [250, 218, 94],
        "hsl": [47.7, 94, 67.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFDEAD",
        "fg": "#000000",
        "name": "Navajo white",
        "kebab": "navajo-white",
        "tone": "",
        "rgb": [255, 222, 173],
        "hsl": [35.9, 100, 83.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#000080",
        "fg": "#FFFFFF",
        "name": "Navy blue",
        "kebab": "navy-blue",
        "tone": "",
        "rgb": [0, 0, 128],
        "hsl": [240, 100, 25.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFA343",
        "fg": "#000000",
        "name": "Neon Carrot",
        "kebab": "neon-carrot",
        "tone": "",
        "rgb": [255, 163, 67],
        "hsl": [30.6, 100, 63.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FE59C2",
        "fg": "#000000",
        "name": "Neon fuchsia",
        "kebab": "neon-fuchsia",
        "tone": "",
        "rgb": [254, 89, 194],
        "hsl": [321.8, 98.8, 67.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#39FF14",
        "fg": "#000000",
        "name": "Neon green",
        "kebab": "neon-green",
        "tone": "",
        "rgb": [57, 255, 20],
        "hsl": [110.6, 100, 53.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#A4DDED",
        "fg": "#000000",
        "name": "Non-photo blue",
        "kebab": "non-photo-blue",
        "tone": "",
        "rgb": [164, 221, 237],
        "hsl": [193.2, 67, 78.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#059033",
        "fg": "#FFFFFF",
        "name": "North Texas Green",
        "kebab": "north-texas-green",
        "tone": "",
        "rgb": [5, 144, 51],
        "hsl": [139.9, 93.3, 29.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#0077BE",
        "fg": "#FFFFFF",
        "name": "Ocean Boat Blue",
        "kebab": "ocean-boat-blue",
        "tone": "",
        "rgb": [0, 119, 190],
        "hsl": [202.4, 100, 37.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#CC7722",
        "fg": "#000000",
        "name": "Ochre",
        "kebab": "ochre",
        "tone": "",
        "rgb": [204, 119, 34],
        "hsl": [30, 71.4, 46.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#008000",
        "fg": "#FFFFFF",
        "name": "Office green",
        "kebab": "office-green",
        "tone": "",
        "rgb": [0, 128, 0],
        "hsl": [120, 100, 25.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#CFB53B",
        "fg": "#000000",
        "name": "Old gold",
        "kebab": "old-gold",
        "tone": "",
        "rgb": [207, 181, 59],
        "hsl": [49.5, 60.7, 52.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FDF5E6",
        "fg": "#000000",
        "name": "Old lace",
        "kebab": "old-lace",
        "tone": "",
        "rgb": [253, 245, 230],
        "hsl": [39.1, 85.2, 94.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#796878",
        "fg": "#FFFFFF",
        "name": "Old lavender",
        "kebab": "old-lavender",
        "tone": "",
        "rgb": [121, 104, 120],
        "hsl": [303.5, 7.6, 44.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#673147",
        "fg": "#FFFFFF",
        "name": "Old mauve",
        "kebab": "old-mauve",
        "tone": "",
        "rgb": [103, 49, 71],
        "hsl": [335.6, 35.5, 29.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#C08081",
        "fg": "#000000",
        "name": "Old rose",
        "kebab": "old-rose",
        "tone": "",
        "rgb": [192, 128, 129],
        "hsl": [359.1, 33.7, 62.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#808000",
        "fg": "#FFFFFF",
        "name": "Olive",
        "kebab": "olive",
        "tone": "",
        "rgb": [128, 128, 0],
        "hsl": [60, 100, 25.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#6B8E23",
        "fg": "#FFFFFF",
        "name": "Olive Drab",
        "kebab": "olive-drab",
        "tone": "",
        "rgb": [107, 142, 35],
        "hsl": [79.6, 60.5, 34.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#BAB86C",
        "fg": "#000000",
        "name": "Olive Green",
        "kebab": "olive-green",
        "tone": "",
        "rgb": [186, 184, 108],
        "hsl": [58.5, 36.1, 57.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#9AB973",
        "fg": "#000000",
        "name": "Olivine",
        "kebab": "olivine",
        "tone": "",
        "rgb": [154, 185, 115],
        "hsl": [86.6, 33.3, 58.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#0F0F0F",
        "fg": "#FFFFFF",
        "name": "Onyx",
        "kebab": "onyx",
        "tone": "",
        "rgb": [15, 15, 15],
        "hsl": [0, 0, 5.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#B784A7",
        "fg": "#000000",
        "name": "Opera mauve",
        "kebab": "opera-mauve",
        "tone": "",
        "rgb": [183, 132, 167],
        "hsl": [318.8, 26.2, 61.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFA500",
        "fg": "#000000",
        "name": "Orange",
        "kebab": "orange",
        "tone": "",
        "rgb": [255, 165, 0],
        "hsl": [38.8, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F8D568",
        "fg": "#000000",
        "name": "Orange Yellow",
        "kebab": "orange-yellow",
        "tone": "",
        "rgb": [248, 213, 104],
        "hsl": [45.4, 91.1, 69],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF9F00",
        "fg": "#000000",
        "name": "Orange peel",
        "kebab": "orange-peel",
        "tone": "",
        "rgb": [255, 159, 0],
        "hsl": [37.4, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF4500",
        "fg": "#FFFFFF",
        "name": "Orange red",
        "kebab": "orange-red",
        "tone": "",
        "rgb": [255, 69, 0],
        "hsl": [16.2, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#DA70D6",
        "fg": "#000000",
        "name": "Orchid",
        "kebab": "orchid",
        "tone": "",
        "rgb": [218, 112, 214],
        "hsl": [302.3, 58.9, 64.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#654321",
        "fg": "#FFFFFF",
        "name": "Otter brown",
        "kebab": "otter-brown",
        "tone": "",
        "rgb": [101, 67, 33],
        "hsl": [30, 50.7, 26.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#414A4C",
        "fg": "#FFFFFF",
        "name": "Outer Space",
        "kebab": "outer-space",
        "tone": "",
        "rgb": [65, 74, 76],
        "hsl": [190.9, 7.8, 27.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF6E4A",
        "fg": "#000000",
        "name": "Outrageous Orange",
        "kebab": "outrageous-orange",
        "tone": "",
        "rgb": [255, 110, 74],
        "hsl": [11.9, 100, 64.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#002147",
        "fg": "#FFFFFF",
        "name": "Oxford Blue",
        "kebab": "oxford-blue",
        "tone": "",
        "rgb": [0, 33, 71],
        "hsl": [212.1, 100, 13.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#1CA9C9",
        "fg": "#000000",
        "name": "Pacific Blue",
        "kebab": "pacific-blue",
        "tone": "",
        "rgb": [28, 169, 201],
        "hsl": [191.1, 75.5, 44.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#006600",
        "fg": "#FFFFFF",
        "name": "Pakistan green",
        "kebab": "pakistan-green",
        "tone": "",
        "rgb": [0, 102, 0],
        "hsl": [120, 100, 20],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#273BE2",
        "fg": "#FFFFFF",
        "name": "Palatinate blue",
        "kebab": "palatinate-blue",
        "tone": "",
        "rgb": [39, 59, 226],
        "hsl": [233.6, 76.3, 52],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#682860",
        "fg": "#FFFFFF",
        "name": "Palatinate purple",
        "kebab": "palatinate-purple",
        "tone": "",
        "rgb": [104, 40, 96],
        "hsl": [307.5, 44.4, 28.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#BCD4E6",
        "fg": "#000000",
        "name": "Pale aqua",
        "kebab": "pale-aqua",
        "tone": "",
        "rgb": [188, 212, 230],
        "hsl": [205.7, 45.7, 82],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#AFEEEE",
        "fg": "#000000",
        "name": "Pale blue",
        "kebab": "pale-blue",
        "tone": "",
        "rgb": [175, 238, 238],
        "hsl": [180, 64.9, 81],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#987654",
        "fg": "#FFFFFF",
        "name": "Pale brown",
        "kebab": "pale-brown",
        "tone": "",
        "rgb": [152, 118, 84],
        "hsl": [30, 28.8, 46.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#AF4035",
        "fg": "#FFFFFF",
        "name": "Pale carmine",
        "kebab": "pale-carmine",
        "tone": "",
        "rgb": [175, 64, 53],
        "hsl": [5.4, 53.5, 44.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#9BC4E2",
        "fg": "#000000",
        "name": "Pale cerulean",
        "kebab": "pale-cerulean",
        "tone": "",
        "rgb": [155, 196, 226],
        "hsl": [205.4, 55, 74.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#DDADAF",
        "fg": "#000000",
        "name": "Pale chestnut",
        "kebab": "pale-chestnut",
        "tone": "",
        "rgb": [221, 173, 175],
        "hsl": [357.5, 41.4, 77.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#DA8A67",
        "fg": "#000000",
        "name": "Pale copper",
        "kebab": "pale-copper",
        "tone": "",
        "rgb": [218, 138, 103],
        "hsl": [18.3, 60.8, 62.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#ABCDEF",
        "fg": "#000000",
        "name": "Pale cornflower blue",
        "kebab": "pale-cornflower-blue",
        "tone": "",
        "rgb": [171, 205, 239],
        "hsl": [210, 68, 80.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E6BE8A",
        "fg": "#000000",
        "name": "Pale gold",
        "kebab": "pale-gold",
        "tone": "",
        "rgb": [230, 190, 138],
        "hsl": [33.9, 64.8, 72.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#EEE8AA",
        "fg": "#000000",
        "name": "Pale goldenrod",
        "kebab": "pale-goldenrod",
        "tone": "",
        "rgb": [238, 232, 170],
        "hsl": [54.7, 66.7, 80],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#98FB98",
        "fg": "#000000",
        "name": "Pale green",
        "kebab": "pale-green",
        "tone": "",
        "rgb": [152, 251, 152],
        "hsl": [120, 92.5, 79],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#DCD0FF",
        "fg": "#000000",
        "name": "Pale lavender",
        "kebab": "pale-lavender",
        "tone": "",
        "rgb": [220, 208, 255],
        "hsl": [255.3, 100, 90.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F984E5",
        "fg": "#000000",
        "name": "Pale magenta",
        "kebab": "pale-magenta",
        "tone": "",
        "rgb": [249, 132, 229],
        "hsl": [310.3, 90.7, 74.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FADADD",
        "fg": "#000000",
        "name": "Pale pink",
        "kebab": "pale-pink",
        "tone": "",
        "rgb": [250, 218, 221],
        "hsl": [354.4, 76.2, 91.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#DDA0DD",
        "fg": "#000000",
        "name": "Pale plum",
        "kebab": "pale-plum",
        "tone": "",
        "rgb": [221, 160, 221],
        "hsl": [300, 47.3, 74.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#DB7093",
        "fg": "#000000",
        "name": "Pale red violet",
        "kebab": "pale-red-violet",
        "tone": "",
        "rgb": [219, 112, 147],
        "hsl": [340.4, 59.8, 64.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#96DED1",
        "fg": "#000000",
        "name": "Pale robin egg blue",
        "kebab": "pale-robin-egg-blue",
        "tone": "",
        "rgb": [150, 222, 209],
        "hsl": [169.2, 52.2, 72.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#C9C0BB",
        "fg": "#000000",
        "name": "Pale silver",
        "kebab": "pale-silver",
        "tone": "",
        "rgb": [201, 192, 187],
        "hsl": [21.4, 11.5, 76.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#ECEBBD",
        "fg": "#000000",
        "name": "Pale spring bud",
        "kebab": "pale-spring-bud",
        "tone": "",
        "rgb": [236, 235, 189],
        "hsl": [58.7, 55.3, 83.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#BC987E",
        "fg": "#000000",
        "name": "Pale taupe",
        "kebab": "pale-taupe",
        "tone": "",
        "rgb": [188, 152, 126],
        "hsl": [25.2, 31.6, 61.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#DB7093",
        "fg": "#000000",
        "name": "Pale violet red",
        "kebab": "pale-violet-red",
        "tone": "",
        "rgb": [219, 112, 147],
        "hsl": [340.4, 59.8, 64.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#78184A",
        "fg": "#FFFFFF",
        "name": "Pansy purple",
        "kebab": "pansy-purple",
        "tone": "",
        "rgb": [120, 24, 74],
        "hsl": [328.8, 66.7, 28.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFEFD5",
        "fg": "#000000",
        "name": "Papaya whip",
        "kebab": "papaya-whip",
        "tone": "",
        "rgb": [255, 239, 213],
        "hsl": [37.1, 100, 91.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#50C878",
        "fg": "#000000",
        "name": "Paris Green",
        "kebab": "paris-green",
        "tone": "",
        "rgb": [80, 200, 120],
        "hsl": [140, 52.2, 54.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#AEC6CF",
        "fg": "#000000",
        "name": "Pastel blue",
        "kebab": "pastel-blue",
        "tone": "",
        "rgb": [174, 198, 207],
        "hsl": [196.4, 25.6, 74.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#836953",
        "fg": "#FFFFFF",
        "name": "Pastel brown",
        "kebab": "pastel-brown",
        "tone": "",
        "rgb": [131, 105, 83],
        "hsl": [27.5, 22.4, 42],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#CFCFC4",
        "fg": "#000000",
        "name": "Pastel gray",
        "kebab": "pastel-gray",
        "tone": "",
        "rgb": [207, 207, 196],
        "hsl": [60, 10.3, 79],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#77DD77",
        "fg": "#000000",
        "name": "Pastel green",
        "kebab": "pastel-green",
        "tone": "",
        "rgb": [119, 221, 119],
        "hsl": [120, 60, 66.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F49AC2",
        "fg": "#000000",
        "name": "Pastel magenta",
        "kebab": "pastel-magenta",
        "tone": "",
        "rgb": [244, 154, 194],
        "hsl": [333.3, 80.4, 78],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFB347",
        "fg": "#000000",
        "name": "Pastel orange",
        "kebab": "pastel-orange",
        "tone": "",
        "rgb": [255, 179, 71],
        "hsl": [35.2, 100, 63.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFD1DC",
        "fg": "#000000",
        "name": "Pastel pink",
        "kebab": "pastel-pink",
        "tone": "",
        "rgb": [255, 209, 220],
        "hsl": [345.7, 100, 91],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#B39EB5",
        "fg": "#000000",
        "name": "Pastel purple",
        "kebab": "pastel-purple",
        "tone": "",
        "rgb": [179, 158, 181],
        "hsl": [294.8, 13.5, 66.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF6961",
        "fg": "#000000",
        "name": "Pastel red",
        "kebab": "pastel-red",
        "tone": "",
        "rgb": [255, 105, 97],
        "hsl": [3, 100, 69],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#CB99C9",
        "fg": "#000000",
        "name": "Pastel violet",
        "kebab": "pastel-violet",
        "tone": "",
        "rgb": [203, 153, 201],
        "hsl": [302.4, 32.5, 69.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FDFD96",
        "fg": "#000000",
        "name": "Pastel yellow",
        "kebab": "pastel-yellow",
        "tone": "",
        "rgb": [253, 253, 150],
        "hsl": [60, 96.3, 79],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#800080",
        "fg": "#FFFFFF",
        "name": "Patriarch",
        "kebab": "patriarch",
        "tone": "",
        "rgb": [128, 0, 128],
        "hsl": [300, 100, 25.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#536878",
        "fg": "#FFFFFF",
        "name": "Payne grey",
        "kebab": "payne-grey",
        "tone": "",
        "rgb": [83, 104, 120],
        "hsl": [205.9, 18.2, 39.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFE5B4",
        "fg": "#000000",
        "name": "Peach",
        "kebab": "peach",
        "tone": "",
        "rgb": [255, 229, 180],
        "hsl": [39.2, 100, 85.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFDAB9",
        "fg": "#000000",
        "name": "Peach puff",
        "kebab": "peach-puff",
        "tone": "",
        "rgb": [255, 218, 185],
        "hsl": [28.3, 100, 86.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FADFAD",
        "fg": "#000000",
        "name": "Peach yellow",
        "kebab": "peach-yellow",
        "tone": "",
        "rgb": [250, 223, 173],
        "hsl": [39, 88.5, 82.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#D1E231",
        "fg": "#000000",
        "name": "Pear",
        "kebab": "pear",
        "tone": "",
        "rgb": [209, 226, 49],
        "hsl": [65.8, 75.3, 53.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#EAE0C8",
        "fg": "#000000",
        "name": "Pearl",
        "kebab": "pearl",
        "tone": "",
        "rgb": [234, 224, 200],
        "hsl": [42.4, 44.7, 85.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#88D8C0",
        "fg": "#000000",
        "name": "Pearl Aqua",
        "kebab": "pearl-aqua",
        "tone": "",
        "rgb": [136, 216, 192],
        "hsl": [162, 50.6, 69],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E6E200",
        "fg": "#000000",
        "name": "Peridot",
        "kebab": "peridot",
        "tone": "",
        "rgb": [230, 226, 0],
        "hsl": [59, 100, 45.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#CCCCFF",
        "fg": "#000000",
        "name": "Periwinkle",
        "kebab": "periwinkle",
        "tone": "",
        "rgb": [204, 204, 255],
        "hsl": [240, 100, 90],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#1C39BB",
        "fg": "#FFFFFF",
        "name": "Persian blue",
        "kebab": "persian-blue",
        "tone": "",
        "rgb": [28, 57, 187],
        "hsl": [229.1, 74, 42.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#32127A",
        "fg": "#FFFFFF",
        "name": "Persian indigo",
        "kebab": "persian-indigo",
        "tone": "",
        "rgb": [50, 18, 122],
        "hsl": [258.5, 74.3, 27.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#D99058",
        "fg": "#000000",
        "name": "Persian orange",
        "kebab": "persian-orange",
        "tone": "",
        "rgb": [217, 144, 88],
        "hsl": [26, 62.9, 59.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F77FBE",
        "fg": "#000000",
        "name": "Persian pink",
        "kebab": "persian-pink",
        "tone": "",
        "rgb": [247, 127, 190],
        "hsl": [328.5, 88.2, 73.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#701C1C",
        "fg": "#FFFFFF",
        "name": "Persian plum",
        "kebab": "persian-plum",
        "tone": "",
        "rgb": [112, 28, 28],
        "hsl": [0, 60, 27.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#CC3333",
        "fg": "#FFFFFF",
        "name": "Persian red",
        "kebab": "persian-red",
        "tone": "",
        "rgb": [204, 51, 51],
        "hsl": [0, 60, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FE28A2",
        "fg": "#FFFFFF",
        "name": "Persian rose",
        "kebab": "persian-rose",
        "tone": "",
        "rgb": [254, 40, 162],
        "hsl": [325.8, 99.1, 57.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#DF00FF",
        "fg": "#FFFFFF",
        "name": "Phlox",
        "kebab": "phlox",
        "tone": "",
        "rgb": [223, 0, 255],
        "hsl": [292.5, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#000F89",
        "fg": "#FFFFFF",
        "name": "Phthalo blue",
        "kebab": "phthalo-blue",
        "tone": "",
        "rgb": [0, 15, 137],
        "hsl": [233.4, 100, 26.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#123524",
        "fg": "#FFFFFF",
        "name": "Phthalo green",
        "kebab": "phthalo-green",
        "tone": "",
        "rgb": [18, 53, 36],
        "hsl": [150.9, 49.3, 13.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FDDDE6",
        "fg": "#000000",
        "name": "Piggy pink",
        "kebab": "piggy-pink",
        "tone": "",
        "rgb": [253, 221, 230],
        "hsl": [343.1, 88.9, 92.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#01796F",
        "fg": "#FFFFFF",
        "name": "Pine green",
        "kebab": "pine-green",
        "tone": "",
        "rgb": [1, 121, 111],
        "hsl": [175, 98.4, 23.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFC0CB",
        "fg": "#000000",
        "name": "Pink",
        "kebab": "pink",
        "tone": "",
        "rgb": [255, 192, 203],
        "hsl": [349.5, 100, 87.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FC74FD",
        "fg": "#000000",
        "name": "Pink Flamingo",
        "kebab": "pink-flamingo",
        "tone": "",
        "rgb": [252, 116, 253],
        "hsl": [299.6, 97.2, 72.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F78FA7",
        "fg": "#000000",
        "name": "Pink Sherbet",
        "kebab": "pink-sherbet",
        "tone": "",
        "rgb": [247, 143, 167],
        "hsl": [346.2, 86.7, 76.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E7ACCF",
        "fg": "#000000",
        "name": "Pink pearl",
        "kebab": "pink-pearl",
        "tone": "",
        "rgb": [231, 172, 207],
        "hsl": [324.4, 55.1, 79],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#93C572",
        "fg": "#000000",
        "name": "Pistachio",
        "kebab": "pistachio",
        "tone": "",
        "rgb": [147, 197, 114],
        "hsl": [96.1, 41.7, 61],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E5E4E2",
        "fg": "#000000",
        "name": "Platinum",
        "kebab": "platinum",
        "tone": "",
        "rgb": [229, 228, 226],
        "hsl": [40, 5.5, 89.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#DDA0DD",
        "fg": "#000000",
        "name": "Plum",
        "kebab": "plum",
        "tone": "",
        "rgb": [221, 160, 221],
        "hsl": [300, 47.3, 74.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF5A36",
        "fg": "#000000",
        "name": "Portland Orange",
        "kebab": "portland-orange",
        "tone": "",
        "rgb": [255, 90, 54],
        "hsl": [10.7, 100, 60.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#B0E0E6",
        "fg": "#000000",
        "name": "Powder blue",
        "kebab": "powder-blue",
        "tone": "",
        "rgb": [176, 224, 230],
        "hsl": [186.7, 51.9, 79.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF8F00",
        "fg": "#000000",
        "name": "Princeton orange",
        "kebab": "princeton-orange",
        "tone": "",
        "rgb": [255, 143, 0],
        "hsl": [33.6, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#003153",
        "fg": "#FFFFFF",
        "name": "Prussian blue",
        "kebab": "prussian-blue",
        "tone": "",
        "rgb": [0, 49, 83],
        "hsl": [204.6, 100, 16.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#DF00FF",
        "fg": "#FFFFFF",
        "name": "Psychedelic purple",
        "kebab": "psychedelic-purple",
        "tone": "",
        "rgb": [223, 0, 255],
        "hsl": [292.5, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#CC8899",
        "fg": "#000000",
        "name": "Puce",
        "kebab": "puce",
        "tone": "",
        "rgb": [204, 136, 153],
        "hsl": [345, 40, 66.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF7518",
        "fg": "#000000",
        "name": "Pumpkin",
        "kebab": "pumpkin",
        "tone": "",
        "rgb": [255, 117, 24],
        "hsl": [24.2, 100, 54.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#800080",
        "fg": "#FFFFFF",
        "name": "Purple",
        "kebab": "purple",
        "tone": "",
        "rgb": [128, 0, 128],
        "hsl": [300, 100, 25.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#69359C",
        "fg": "#FFFFFF",
        "name": "Purple Heart",
        "kebab": "purple-heart",
        "tone": "",
        "rgb": [105, 53, 156],
        "hsl": [270.3, 49.3, 41],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#9D81BA",
        "fg": "#000000",
        "name": "Purple Mountains Majesty",
        "kebab": "purple-mountains-majesty",
        "tone": "",
        "rgb": [157, 129, 186],
        "hsl": [269.5, 29.2, 61.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#9678B6",
        "fg": "#000000",
        "name": "Purple mountain majesty",
        "kebab": "purple-mountain-majesty",
        "tone": "",
        "rgb": [150, 120, 182],
        "hsl": [269, 29.8, 59.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FE4EDA",
        "fg": "#000000",
        "name": "Purple pizzazz",
        "kebab": "purple-pizzazz",
        "tone": "",
        "rgb": [254, 78, 218],
        "hsl": [312.3, 98.9, 65.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#50404D",
        "fg": "#FFFFFF",
        "name": "Purple taupe",
        "kebab": "purple-taupe",
        "tone": "",
        "rgb": [80, 64, 77],
        "hsl": [311.3, 11.1, 28.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#5D8AA8",
        "fg": "#FFFFFF",
        "name": "Rackley",
        "kebab": "rackley",
        "tone": "",
        "rgb": [93, 138, 168],
        "hsl": [204, 30.1, 51.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF355E",
        "fg": "#FFFFFF",
        "name": "Radical Red",
        "kebab": "radical-red",
        "tone": "",
        "rgb": [255, 53, 94],
        "hsl": [347.8, 100, 60.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E30B5D",
        "fg": "#FFFFFF",
        "name": "Raspberry",
        "kebab": "raspberry",
        "tone": "",
        "rgb": [227, 11, 93],
        "hsl": [337.2, 90.8, 46.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#915F6D",
        "fg": "#FFFFFF",
        "name": "Raspberry glace",
        "kebab": "raspberry-glace",
        "tone": "",
        "rgb": [145, 95, 109],
        "hsl": [343.2, 20.8, 47.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E25098",
        "fg": "#000000",
        "name": "Raspberry pink",
        "kebab": "raspberry-pink",
        "tone": "",
        "rgb": [226, 80, 152],
        "hsl": [330.4, 71.6, 60],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#B3446C",
        "fg": "#FFFFFF",
        "name": "Raspberry rose",
        "kebab": "raspberry-rose",
        "tone": "",
        "rgb": [179, 68, 108],
        "hsl": [338.4, 44.9, 48.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#D68A59",
        "fg": "#000000",
        "name": "Raw Sienna",
        "kebab": "raw-sienna",
        "tone": "",
        "rgb": [214, 138, 89],
        "hsl": [23.5, 60.4, 59.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF33CC",
        "fg": "#FFFFFF",
        "name": "Razzle dazzle rose",
        "kebab": "razzle-dazzle-rose",
        "tone": "",
        "rgb": [255, 51, 204],
        "hsl": [315, 100, 60],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E3256B",
        "fg": "#FFFFFF",
        "name": "Razzmatazz",
        "kebab": "razzmatazz",
        "tone": "",
        "rgb": [227, 37, 107],
        "hsl": [337.9, 77.2, 51.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF0000",
        "fg": "#FFFFFF",
        "name": "Red",
        "kebab": "red",
        "tone": "",
        "rgb": [255, 0, 0],
        "hsl": [0, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF5349",
        "fg": "#000000",
        "name": "Red Orange",
        "kebab": "red-orange",
        "tone": "",
        "rgb": [255, 83, 73],
        "hsl": [3.3, 100, 64.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#A52A2A",
        "fg": "#FFFFFF",
        "name": "Red brown",
        "kebab": "red-brown",
        "tone": "",
        "rgb": [165, 42, 42],
        "hsl": [0, 59.4, 40.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#C71585",
        "fg": "#FFFFFF",
        "name": "Red violet",
        "kebab": "red-violet",
        "tone": "",
        "rgb": [199, 21, 133],
        "hsl": [322.2, 80.9, 43.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#004040",
        "fg": "#FFFFFF",
        "name": "Rich black",
        "kebab": "rich-black",
        "tone": "",
        "rgb": [0, 64, 64],
        "hsl": [180, 100, 12.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#D70040",
        "fg": "#FFFFFF",
        "name": "Rich carmine",
        "kebab": "rich-carmine",
        "tone": "",
        "rgb": [215, 0, 64],
        "hsl": [342.1, 100, 42.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#0892D0",
        "fg": "#FFFFFF",
        "name": "Rich electric blue",
        "kebab": "rich-electric-blue",
        "tone": "",
        "rgb": [8, 146, 208],
        "hsl": [198.6, 92.6, 42.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#B666D2",
        "fg": "#000000",
        "name": "Rich lilac",
        "kebab": "rich-lilac",
        "tone": "",
        "rgb": [182, 102, 210],
        "hsl": [284.4, 54.5, 61.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#B03060",
        "fg": "#FFFFFF",
        "name": "Rich maroon",
        "kebab": "rich-maroon",
        "tone": "",
        "rgb": [176, 48, 96],
        "hsl": [337.5, 57.1, 43.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#414833",
        "fg": "#FFFFFF",
        "name": "Rifle green",
        "kebab": "rifle-green",
        "tone": "",
        "rgb": [65, 72, 51],
        "hsl": [80, 17.1, 24.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#1FCECB",
        "fg": "#000000",
        "name": "Robins Egg Blue",
        "kebab": "robins-egg-blue",
        "tone": "",
        "rgb": [31, 206, 203],
        "hsl": [179, 73.8, 46.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF007F",
        "fg": "#FFFFFF",
        "name": "Rose",
        "kebab": "rose",
        "tone": "",
        "rgb": [255, 0, 127],
        "hsl": [330.1, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F9429E",
        "fg": "#000000",
        "name": "Rose bonbon",
        "kebab": "rose-bonbon",
        "tone": "",
        "rgb": [249, 66, 158],
        "hsl": [329.8, 93.8, 61.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#674846",
        "fg": "#FFFFFF",
        "name": "Rose ebony",
        "kebab": "rose-ebony",
        "tone": "",
        "rgb": [103, 72, 70],
        "hsl": [3.6, 19.1, 33.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#B76E79",
        "fg": "#000000",
        "name": "Rose gold",
        "kebab": "rose-gold",
        "tone": "",
        "rgb": [183, 110, 121],
        "hsl": [351, 33.6, 57.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E32636",
        "fg": "#FFFFFF",
        "name": "Rose madder",
        "kebab": "rose-madder",
        "tone": "",
        "rgb": [227, 38, 54],
        "hsl": [354.9, 77.1, 52],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF66CC",
        "fg": "#000000",
        "name": "Rose pink",
        "kebab": "rose-pink",
        "tone": "",
        "rgb": [255, 102, 204],
        "hsl": [320, 100, 70],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#AA98A9",
        "fg": "#000000",
        "name": "Rose quartz",
        "kebab": "rose-quartz",
        "tone": "",
        "rgb": [170, 152, 169],
        "hsl": [303.3, 9.6, 63.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#905D5D",
        "fg": "#FFFFFF",
        "name": "Rose taupe",
        "kebab": "rose-taupe",
        "tone": "",
        "rgb": [144, 93, 93],
        "hsl": [0, 21.5, 46.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#AB4E52",
        "fg": "#FFFFFF",
        "name": "Rose vale",
        "kebab": "rose-vale",
        "tone": "",
        "rgb": [171, 78, 82],
        "hsl": [357.4, 37.3, 48.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#65000B",
        "fg": "#FFFFFF",
        "name": "Rosewood",
        "kebab": "rosewood",
        "tone": "",
        "rgb": [101, 0, 11],
        "hsl": [353.5, 100, 19.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#D40000",
        "fg": "#FFFFFF",
        "name": "Rosso corsa",
        "kebab": "rosso-corsa",
        "tone": "",
        "rgb": [212, 0, 0],
        "hsl": [0, 100, 41.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#BC8F8F",
        "fg": "#000000",
        "name": "Rosy brown",
        "kebab": "rosy-brown",
        "tone": "",
        "rgb": [188, 143, 143],
        "hsl": [0, 25.1, 64.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#0038A8",
        "fg": "#FFFFFF",
        "name": "Royal azure",
        "kebab": "royal-azure",
        "tone": "",
        "rgb": [0, 56, 168],
        "hsl": [220, 100, 32.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#4169E1",
        "fg": "#FFFFFF",
        "name": "Royal blue",
        "kebab": "royal-blue",
        "tone": "",
        "rgb": [65, 105, 225],
        "hsl": [225, 72.7, 56.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#CA2C92",
        "fg": "#FFFFFF",
        "name": "Royal fuchsia",
        "kebab": "royal-fuchsia",
        "tone": "",
        "rgb": [202, 44, 146],
        "hsl": [321.3, 64.2, 48.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#7851A9",
        "fg": "#FFFFFF",
        "name": "Royal purple",
        "kebab": "royal-purple",
        "tone": "",
        "rgb": [120, 81, 169],
        "hsl": [266.6, 35.2, 49],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E0115F",
        "fg": "#FFFFFF",
        "name": "Ruby",
        "kebab": "ruby",
        "tone": "",
        "rgb": [224, 17, 95],
        "hsl": [337.4, 85.9, 47.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF0028",
        "fg": "#FFFFFF",
        "name": "Ruddy",
        "kebab": "ruddy",
        "tone": "",
        "rgb": [255, 0, 40],
        "hsl": [350.6, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#BB6528",
        "fg": "#FFFFFF",
        "name": "Ruddy brown",
        "kebab": "ruddy-brown",
        "tone": "",
        "rgb": [187, 101, 40],
        "hsl": [24.9, 64.8, 44.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E18E96",
        "fg": "#000000",
        "name": "Ruddy pink",
        "kebab": "ruddy-pink",
        "tone": "",
        "rgb": [225, 142, 150],
        "hsl": [354.2, 58, 72],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#A81C07",
        "fg": "#FFFFFF",
        "name": "Rufous",
        "kebab": "rufous",
        "tone": "",
        "rgb": [168, 28, 7],
        "hsl": [7.8, 92, 34.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#80461B",
        "fg": "#FFFFFF",
        "name": "Russet",
        "kebab": "russet",
        "tone": "",
        "rgb": [128, 70, 27],
        "hsl": [25.5, 65.2, 30.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#B7410E",
        "fg": "#FFFFFF",
        "name": "Rust",
        "kebab": "rust",
        "tone": "",
        "rgb": [183, 65, 14],
        "hsl": [18.1, 85.8, 38.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#00563F",
        "fg": "#FFFFFF",
        "name": "Sacramento State green",
        "kebab": "sacramento-state-green",
        "tone": "",
        "rgb": [0, 86, 63],
        "hsl": [164, 100, 16.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#8B4513",
        "fg": "#FFFFFF",
        "name": "Saddle brown",
        "kebab": "saddle-brown",
        "tone": "",
        "rgb": [139, 69, 19],
        "hsl": [25, 75.9, 31],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF6700",
        "fg": "#000000",
        "name": "Safety orange",
        "kebab": "safety-orange",
        "tone": "",
        "rgb": [255, 103, 0],
        "hsl": [24.2, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F4C430",
        "fg": "#000000",
        "name": "Saffron",
        "kebab": "saffron",
        "tone": "",
        "rgb": [244, 196, 48],
        "hsl": [45.3, 89.9, 57.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#23297A",
        "fg": "#FFFFFF",
        "name": "Saint Patrick Blue",
        "kebab": "saint-patrick-blue",
        "tone": "",
        "rgb": [35, 41, 122],
        "hsl": [235.9, 55.4, 30.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF8C69",
        "fg": "#000000",
        "name": "Salmon",
        "kebab": "salmon",
        "tone": "",
        "rgb": [255, 140, 105],
        "hsl": [14, 100, 70.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF91A4",
        "fg": "#000000",
        "name": "Salmon pink",
        "kebab": "salmon-pink",
        "tone": "",
        "rgb": [255, 145, 164],
        "hsl": [349.6, 100, 78.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#C2B280",
        "fg": "#000000",
        "name": "Sand",
        "kebab": "sand",
        "tone": "",
        "rgb": [194, 178, 128],
        "hsl": [45.5, 35.1, 63.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#967117",
        "fg": "#FFFFFF",
        "name": "Sand dune",
        "kebab": "sand-dune",
        "tone": "",
        "rgb": [150, 113, 23],
        "hsl": [42.5, 73.4, 33.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#ECD540",
        "fg": "#000000",
        "name": "Sandstorm",
        "kebab": "sandstorm",
        "tone": "",
        "rgb": [236, 213, 64],
        "hsl": [52, 81.9, 58.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F4A460",
        "fg": "#000000",
        "name": "Sandy brown",
        "kebab": "sandy-brown",
        "tone": "",
        "rgb": [244, 164, 96],
        "hsl": [27.6, 87.1, 66.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#967117",
        "fg": "#FFFFFF",
        "name": "Sandy taupe",
        "kebab": "sandy-taupe",
        "tone": "",
        "rgb": [150, 113, 23],
        "hsl": [42.5, 73.4, 33.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#507D2A",
        "fg": "#FFFFFF",
        "name": "Sap green",
        "kebab": "sap-green",
        "tone": "",
        "rgb": [80, 125, 42],
        "hsl": [92.5, 49.7, 32.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#0F52BA",
        "fg": "#FFFFFF",
        "name": "Sapphire",
        "kebab": "sapphire",
        "tone": "",
        "rgb": [15, 82, 186],
        "hsl": [216.5, 85.1, 39.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#CBA135",
        "fg": "#000000",
        "name": "Satin sheen gold",
        "kebab": "satin-sheen-gold",
        "tone": "",
        "rgb": [203, 161, 53],
        "hsl": [43.2, 59.1, 50.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF2400",
        "fg": "#FFFFFF",
        "name": "Scarlet",
        "kebab": "scarlet",
        "tone": "",
        "rgb": [255, 36, 0],
        "hsl": [8.5, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFD800",
        "fg": "#000000",
        "name": "School bus yellow",
        "kebab": "school-bus-yellow",
        "tone": "",
        "rgb": [255, 216, 0],
        "hsl": [50.8, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#76FF7A",
        "fg": "#000000",
        "name": "Screamin Green",
        "kebab": "screamin-green",
        "tone": "",
        "rgb": [118, 255, 122],
        "hsl": [121.8, 100, 73.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#006994",
        "fg": "#FFFFFF",
        "name": "Sea blue",
        "kebab": "sea-blue",
        "tone": "",
        "rgb": [0, 105, 148],
        "hsl": [197.4, 100, 29],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#2E8B57",
        "fg": "#FFFFFF",
        "name": "Sea green",
        "kebab": "sea-green",
        "tone": "",
        "rgb": [46, 139, 87],
        "hsl": [146.5, 50.3, 36.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#321414",
        "fg": "#FFFFFF",
        "name": "Seal brown",
        "kebab": "seal-brown",
        "tone": "",
        "rgb": [50, 20, 20],
        "hsl": [0, 42.9, 13.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFF5EE",
        "fg": "#000000",
        "name": "Seashell",
        "kebab": "seashell",
        "tone": "",
        "rgb": [255, 245, 238],
        "hsl": [24.7, 100, 96.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFBA00",
        "fg": "#000000",
        "name": "Selective yellow",
        "kebab": "selective-yellow",
        "tone": "",
        "rgb": [255, 186, 0],
        "hsl": [43.8, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#704214",
        "fg": "#FFFFFF",
        "name": "Sepia",
        "kebab": "sepia",
        "tone": "",
        "rgb": [112, 66, 20],
        "hsl": [30, 69.7, 25.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#8A795D",
        "fg": "#FFFFFF",
        "name": "Shadow",
        "kebab": "shadow",
        "tone": "",
        "rgb": [138, 121, 93],
        "hsl": [37.3, 19.5, 45.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#45CEA2",
        "fg": "#000000",
        "name": "Shamrock",
        "kebab": "shamrock",
        "tone": "",
        "rgb": [69, 206, 162],
        "hsl": [160.7, 58.3, 53.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#009E60",
        "fg": "#FFFFFF",
        "name": "Shamrock green",
        "kebab": "shamrock-green",
        "tone": "",
        "rgb": [0, 158, 96],
        "hsl": [156.5, 100, 31],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FC0FC0",
        "fg": "#FFFFFF",
        "name": "Shocking pink",
        "kebab": "shocking-pink",
        "tone": "",
        "rgb": [252, 15, 192],
        "hsl": [315.2, 97.5, 52.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#882D17",
        "fg": "#FFFFFF",
        "name": "Sienna",
        "kebab": "sienna",
        "tone": "",
        "rgb": [136, 45, 23],
        "hsl": [11.7, 71.1, 31.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#C0C0C0",
        "fg": "#000000",
        "name": "Silver",
        "kebab": "silver",
        "tone": "",
        "rgb": [192, 192, 192],
        "hsl": [0, 0, 75.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#CB410B",
        "fg": "#FFFFFF",
        "name": "Sinopia",
        "kebab": "sinopia",
        "tone": "",
        "rgb": [203, 65, 11],
        "hsl": [16.9, 89.7, 42],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#007474",
        "fg": "#FFFFFF",
        "name": "Skobeloff",
        "kebab": "skobeloff",
        "tone": "",
        "rgb": [0, 116, 116],
        "hsl": [180, 100, 22.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#87CEEB",
        "fg": "#000000",
        "name": "Sky blue",
        "kebab": "sky-blue",
        "tone": "",
        "rgb": [135, 206, 235],
        "hsl": [197.4, 71.4, 72.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#CF71AF",
        "fg": "#000000",
        "name": "Sky magenta",
        "kebab": "sky-magenta",
        "tone": "",
        "rgb": [207, 113, 175],
        "hsl": [320.4, 49.5, 62.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#6A5ACD",
        "fg": "#FFFFFF",
        "name": "Slate blue",
        "kebab": "slate-blue",
        "tone": "",
        "rgb": [106, 90, 205],
        "hsl": [248.3, 53.5, 57.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#708090",
        "fg": "#FFFFFF",
        "name": "Slate gray",
        "kebab": "slate-gray",
        "tone": "",
        "rgb": [112, 128, 144],
        "hsl": [210, 12.6, 50.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#003399",
        "fg": "#FFFFFF",
        "name": "Smalt",
        "kebab": "smalt",
        "tone": "",
        "rgb": [0, 51, 153],
        "hsl": [220, 100, 30],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#933D41",
        "fg": "#FFFFFF",
        "name": "Smokey topaz",
        "kebab": "smokey-topaz",
        "tone": "",
        "rgb": [147, 61, 65],
        "hsl": [357.2, 41.3, 40.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#100C08",
        "fg": "#FFFFFF",
        "name": "Smoky black",
        "kebab": "smoky-black",
        "tone": "",
        "rgb": [16, 12, 8],
        "hsl": [30, 33.3, 4.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFFAFA",
        "fg": "#000000",
        "name": "Snow",
        "kebab": "snow",
        "tone": "",
        "rgb": [255, 250, 250],
        "hsl": [0, 100, 99],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#0FC0FC",
        "fg": "#000000",
        "name": "Spiro Disco Ball",
        "kebab": "spiro-disco-ball",
        "tone": "",
        "rgb": [15, 192, 252],
        "hsl": [195.2, 97.5, 52.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#A7FC00",
        "fg": "#000000",
        "name": "Spring bud",
        "kebab": "spring-bud",
        "tone": "",
        "rgb": [167, 252, 0],
        "hsl": [80.2, 100, 49.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#00FF7F",
        "fg": "#000000",
        "name": "Spring green",
        "kebab": "spring-green",
        "tone": "",
        "rgb": [0, 255, 127],
        "hsl": [149.9, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#4682B4",
        "fg": "#FFFFFF",
        "name": "Steel blue",
        "kebab": "steel-blue",
        "tone": "",
        "rgb": [70, 130, 180],
        "hsl": [207.3, 44, 49],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FADA5E",
        "fg": "#000000",
        "name": "Stil de grain yellow",
        "kebab": "stil-de-grain-yellow",
        "tone": "",
        "rgb": [250, 218, 94],
        "hsl": [47.7, 94, 67.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#990000",
        "fg": "#FFFFFF",
        "name": "Stizza",
        "kebab": "stizza",
        "tone": "",
        "rgb": [153, 0, 0],
        "hsl": [0, 100, 30],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#008080",
        "fg": "#FFFFFF",
        "name": "Stormcloud",
        "kebab": "stormcloud",
        "tone": "",
        "rgb": [0, 128, 128],
        "hsl": [180, 100, 25.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E4D96F",
        "fg": "#000000",
        "name": "Straw",
        "kebab": "straw",
        "tone": "",
        "rgb": [228, 217, 111],
        "hsl": [54.4, 68.4, 66.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFCC33",
        "fg": "#000000",
        "name": "Sunglow",
        "kebab": "sunglow",
        "tone": "",
        "rgb": [255, 204, 51],
        "hsl": [45, 100, 60],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FAD6A5",
        "fg": "#000000",
        "name": "Sunset",
        "kebab": "sunset",
        "tone": "",
        "rgb": [250, 214, 165],
        "hsl": [34.6, 89.5, 81.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FD5E53",
        "fg": "#000000",
        "name": "Sunset Orange",
        "kebab": "sunset-orange",
        "tone": "",
        "rgb": [253, 94, 83],
        "hsl": [3.9, 97.7, 65.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#D2B48C",
        "fg": "#000000",
        "name": "Tan",
        "kebab": "tan",
        "tone": "",
        "rgb": [210, 180, 140],
        "hsl": [34.3, 43.8, 68.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F94D00",
        "fg": "#FFFFFF",
        "name": "Tangelo",
        "kebab": "tangelo",
        "tone": "",
        "rgb": [249, 77, 0],
        "hsl": [18.6, 100, 48.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F28500",
        "fg": "#000000",
        "name": "Tangerine",
        "kebab": "tangerine",
        "tone": "",
        "rgb": [242, 133, 0],
        "hsl": [33, 100, 47.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFCC00",
        "fg": "#000000",
        "name": "Tangerine yellow",
        "kebab": "tangerine-yellow",
        "tone": "",
        "rgb": [255, 204, 0],
        "hsl": [48, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#483C32",
        "fg": "#FFFFFF",
        "name": "Taupe",
        "kebab": "taupe",
        "tone": "",
        "rgb": [72, 60, 50],
        "hsl": [27.3, 18, 23.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#8B8589",
        "fg": "#000000",
        "name": "Taupe gray",
        "kebab": "taupe-gray",
        "tone": "",
        "rgb": [139, 133, 137],
        "hsl": [320, 2.5, 53.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#CD5700",
        "fg": "#FFFFFF",
        "name": "Tawny",
        "kebab": "tawny",
        "tone": "",
        "rgb": [205, 87, 0],
        "hsl": [25.5, 100, 40.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#D0F0C0",
        "fg": "#000000",
        "name": "Tea green",
        "kebab": "tea-green",
        "tone": "",
        "rgb": [208, 240, 192],
        "hsl": [100, 61.5, 84.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F4C2C2",
        "fg": "#000000",
        "name": "Tea rose",
        "kebab": "tea-rose",
        "tone": "",
        "rgb": [244, 194, 194],
        "hsl": [0, 69.4, 85.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#008080",
        "fg": "#FFFFFF",
        "name": "Teal",
        "kebab": "teal",
        "tone": "",
        "rgb": [0, 128, 128],
        "hsl": [180, 100, 25.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#367588",
        "fg": "#FFFFFF",
        "name": "Teal blue",
        "kebab": "teal-blue",
        "tone": "",
        "rgb": [54, 117, 136],
        "hsl": [193.9, 43.2, 37.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#006D5B",
        "fg": "#FFFFFF",
        "name": "Teal green",
        "kebab": "teal-green",
        "tone": "",
        "rgb": [0, 109, 91],
        "hsl": [170.1, 100, 21.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E2725B",
        "fg": "#000000",
        "name": "Terra cotta",
        "kebab": "terra-cotta",
        "tone": "",
        "rgb": [226, 114, 91],
        "hsl": [10.2, 69.9, 62.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#D8BFD8",
        "fg": "#000000",
        "name": "Thistle",
        "kebab": "thistle",
        "tone": "",
        "rgb": [216, 191, 216],
        "hsl": [300, 24.3, 79.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#DE6FA1",
        "fg": "#000000",
        "name": "Thulian pink",
        "kebab": "thulian-pink",
        "tone": "",
        "rgb": [222, 111, 161],
        "hsl": [333, 62.7, 65.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FC89AC",
        "fg": "#000000",
        "name": "Tickle Me Pink",
        "kebab": "tickle-me-pink",
        "tone": "",
        "rgb": [252, 137, 172],
        "hsl": [341.7, 95, 76.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#0ABAB5",
        "fg": "#000000",
        "name": "Tiffany Blue",
        "kebab": "tiffany-blue",
        "tone": "",
        "rgb": [10, 186, 181],
        "hsl": [178.3, 89.8, 38.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E08D3C",
        "fg": "#000000",
        "name": "Tiger eye",
        "kebab": "tiger-eye",
        "tone": "",
        "rgb": [224, 141, 60],
        "hsl": [29.6, 72.6, 55.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#DBD7D2",
        "fg": "#000000",
        "name": "Timberwolf",
        "kebab": "timberwolf",
        "tone": "",
        "rgb": [219, 215, 210],
        "hsl": [33.3, 11.1, 84.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#EEE600",
        "fg": "#000000",
        "name": "Titanium yellow",
        "kebab": "titanium-yellow",
        "tone": "",
        "rgb": [238, 230, 0],
        "hsl": [58, 100, 46.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF6347",
        "fg": "#000000",
        "name": "Tomato",
        "kebab": "tomato",
        "tone": "",
        "rgb": [255, 99, 71],
        "hsl": [9.1, 100, 63.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#746CC0",
        "fg": "#FFFFFF",
        "name": "Toolbox",
        "kebab": "toolbox",
        "tone": "",
        "rgb": [116, 108, 192],
        "hsl": [245.7, 40, 58.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFC87C",
        "fg": "#000000",
        "name": "Topaz",
        "kebab": "topaz",
        "tone": "",
        "rgb": [255, 200, 124],
        "hsl": [34.8, 100, 74.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FD0E35",
        "fg": "#FFFFFF",
        "name": "Tractor red",
        "kebab": "tractor-red",
        "tone": "",
        "rgb": [253, 14, 53],
        "hsl": [350.2, 98.4, 52.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#808080",
        "fg": "#FFFFFF",
        "name": "Trolley Grey",
        "kebab": "trolley-grey",
        "tone": "",
        "rgb": [128, 128, 128],
        "hsl": [0, 0, 50.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#00755E",
        "fg": "#FFFFFF",
        "name": "Tropical rain forest",
        "kebab": "tropical-rain-forest",
        "tone": "",
        "rgb": [0, 117, 94],
        "hsl": [168.2, 100, 22.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#0073CF",
        "fg": "#FFFFFF",
        "name": "True Blue",
        "kebab": "true-blue",
        "tone": "",
        "rgb": [0, 115, 207],
        "hsl": [206.7, 100, 40.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#417DC1",
        "fg": "#FFFFFF",
        "name": "Tufts Blue",
        "kebab": "tufts-blue",
        "tone": "",
        "rgb": [65, 125, 193],
        "hsl": [211.9, 50.8, 50.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#DEAA88",
        "fg": "#000000",
        "name": "Tumbleweed",
        "kebab": "tumbleweed",
        "tone": "",
        "rgb": [222, 170, 136],
        "hsl": [23.7, 56.6, 70.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#B57281",
        "fg": "#000000",
        "name": "Turkish rose",
        "kebab": "turkish-rose",
        "tone": "",
        "rgb": [181, 114, 129],
        "hsl": [346.6, 31.2, 57.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#30D5C8",
        "fg": "#000000",
        "name": "Turquoise",
        "kebab": "turquoise",
        "tone": "",
        "rgb": [48, 213, 200],
        "hsl": [175.3, 66.3, 51.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#00FFEF",
        "fg": "#000000",
        "name": "Turquoise blue",
        "kebab": "turquoise-blue",
        "tone": "",
        "rgb": [0, 255, 239],
        "hsl": [176.2, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#A0D6B4",
        "fg": "#000000",
        "name": "Turquoise green",
        "kebab": "turquoise-green",
        "tone": "",
        "rgb": [160, 214, 180],
        "hsl": [142.2, 39.7, 73.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#66424D",
        "fg": "#FFFFFF",
        "name": "Tuscan red",
        "kebab": "tuscan-red",
        "tone": "",
        "rgb": [102, 66, 77],
        "hsl": [341.7, 21.4, 32.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#8A496B",
        "fg": "#FFFFFF",
        "name": "Twilight lavender",
        "kebab": "twilight-lavender",
        "tone": "",
        "rgb": [138, 73, 107],
        "hsl": [328.6, 30.8, 41.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#66023C",
        "fg": "#FFFFFF",
        "name": "Tyrian purple",
        "kebab": "tyrian-purple",
        "tone": "",
        "rgb": [102, 2, 60],
        "hsl": [325.2, 96.2, 20.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#0033AA",
        "fg": "#FFFFFF",
        "name": "UA blue",
        "kebab": "ua-blue",
        "tone": "",
        "rgb": [0, 51, 170],
        "hsl": [222, 100, 33.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#D9004C",
        "fg": "#FFFFFF",
        "name": "UA red",
        "kebab": "ua-red",
        "tone": "",
        "rgb": [217, 0, 76],
        "hsl": [339, 100, 42.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#536895",
        "fg": "#FFFFFF",
        "name": "UCLA Blue",
        "kebab": "ucla-blue",
        "tone": "",
        "rgb": [83, 104, 149],
        "hsl": [220.9, 28.4, 45.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFB300",
        "fg": "#000000",
        "name": "UCLA Gold",
        "kebab": "ucla-gold",
        "tone": "",
        "rgb": [255, 179, 0],
        "hsl": [42.1, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#3CD070",
        "fg": "#000000",
        "name": "UFO Green",
        "kebab": "ufo-green",
        "tone": "",
        "rgb": [60, 208, 112],
        "hsl": [141.1, 61.2, 52.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#014421",
        "fg": "#FFFFFF",
        "name": "UP Forest green",
        "kebab": "up-forest-green",
        "tone": "",
        "rgb": [1, 68, 33],
        "hsl": [148.7, 97.1, 13.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#7B1113",
        "fg": "#FFFFFF",
        "name": "UP Maroon",
        "kebab": "up-maroon",
        "tone": "",
        "rgb": [123, 17, 19],
        "hsl": [358.9, 75.7, 27.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#990000",
        "fg": "#FFFFFF",
        "name": "USC Cardinal",
        "kebab": "usc-cardinal",
        "tone": "",
        "rgb": [153, 0, 0],
        "hsl": [0, 100, 30],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFCC00",
        "fg": "#000000",
        "name": "USC Gold",
        "kebab": "usc-gold",
        "tone": "",
        "rgb": [255, 204, 0],
        "hsl": [48, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#8878C3",
        "fg": "#000000",
        "name": "Ube",
        "kebab": "ube",
        "tone": "",
        "rgb": [136, 120, 195],
        "hsl": [252.8, 38.5, 61.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF6FFF",
        "fg": "#000000",
        "name": "Ultra pink",
        "kebab": "ultra-pink",
        "tone": "",
        "rgb": [255, 111, 255],
        "hsl": [300, 100, 71.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#120A8F",
        "fg": "#FFFFFF",
        "name": "Ultramarine",
        "kebab": "ultramarine",
        "tone": "",
        "rgb": [18, 10, 143],
        "hsl": [243.6, 86.9, 30],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#4166F5",
        "fg": "#FFFFFF",
        "name": "Ultramarine blue",
        "kebab": "ultramarine-blue",
        "tone": "",
        "rgb": [65, 102, 245],
        "hsl": [227.7, 90, 60.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#635147",
        "fg": "#FFFFFF",
        "name": "Umber",
        "kebab": "umber",
        "tone": "",
        "rgb": [99, 81, 71],
        "hsl": [21.4, 16.5, 33.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#5B92E5",
        "fg": "#000000",
        "name": "United Nations blue",
        "kebab": "united-nations-blue",
        "tone": "",
        "rgb": [91, 146, 229],
        "hsl": [216.1, 72.6, 62.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#B78727",
        "fg": "#000000",
        "name": "University of California Gold",
        "kebab": "university-of-california-gold",
        "tone": "",
        "rgb": [183, 135, 39],
        "hsl": [40, 64.9, 43.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFFF66",
        "fg": "#000000",
        "name": "Unmellow Yellow",
        "kebab": "unmellow-yellow",
        "tone": "",
        "rgb": [255, 255, 102],
        "hsl": [60, 100, 70],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#AE2029",
        "fg": "#FFFFFF",
        "name": "Upsdell red",
        "kebab": "upsdell-red",
        "tone": "",
        "rgb": [174, 32, 41],
        "hsl": [356.2, 68.9, 40.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E1AD21",
        "fg": "#000000",
        "name": "Urobilin",
        "kebab": "urobilin",
        "tone": "",
        "rgb": [225, 173, 33],
        "hsl": [43.8, 76.2, 50.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#D3003F",
        "fg": "#FFFFFF",
        "name": "Utah Crimson",
        "kebab": "utah-crimson",
        "tone": "",
        "rgb": [211, 0, 63],
        "hsl": [342.1, 100, 41.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F3E5AB",
        "fg": "#000000",
        "name": "Vanilla",
        "kebab": "vanilla",
        "tone": "",
        "rgb": [243, 229, 171],
        "hsl": [48.3, 75, 81.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#C5B358",
        "fg": "#000000",
        "name": "Vegas gold",
        "kebab": "vegas-gold",
        "tone": "",
        "rgb": [197, 179, 88],
        "hsl": [50.1, 48.4, 55.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#C80815",
        "fg": "#FFFFFF",
        "name": "Venetian red",
        "kebab": "venetian-red",
        "tone": "",
        "rgb": [200, 8, 21],
        "hsl": [355.9, 92.3, 40.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#43B3AE",
        "fg": "#000000",
        "name": "Verdigris",
        "kebab": "verdigris",
        "tone": "",
        "rgb": [67, 179, 174],
        "hsl": [177.3, 45.5, 48.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#E34234",
        "fg": "#FFFFFF",
        "name": "Vermilion",
        "kebab": "vermilion",
        "tone": "",
        "rgb": [227, 66, 52],
        "hsl": [4.8, 75.8, 54.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#A020F0",
        "fg": "#FFFFFF",
        "name": "Veronica",
        "kebab": "veronica",
        "tone": "",
        "rgb": [160, 32, 240],
        "hsl": [276.9, 87.4, 53.3],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#EE82EE",
        "fg": "#000000",
        "name": "Violet",
        "kebab": "violet",
        "tone": "",
        "rgb": [238, 130, 238],
        "hsl": [300, 76.1, 72.2],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#324AB2",
        "fg": "#FFFFFF",
        "name": "Violet Blue",
        "kebab": "violet-blue",
        "tone": "",
        "rgb": [50, 74, 178],
        "hsl": [228.8, 56.1, 44.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F75394",
        "fg": "#000000",
        "name": "Violet Red",
        "kebab": "violet-red",
        "tone": "",
        "rgb": [247, 83, 148],
        "hsl": [336.2, 91.1, 64.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#40826D",
        "fg": "#FFFFFF",
        "name": "Viridian",
        "kebab": "viridian",
        "tone": "",
        "rgb": [64, 130, 109],
        "hsl": [160.9, 34, 38],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#922724",
        "fg": "#FFFFFF",
        "name": "Vivid auburn",
        "kebab": "vivid-auburn",
        "tone": "",
        "rgb": [146, 39, 36],
        "hsl": [1.6, 60.4, 35.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#9F1D35",
        "fg": "#FFFFFF",
        "name": "Vivid burgundy",
        "kebab": "vivid-burgundy",
        "tone": "",
        "rgb": [159, 29, 53],
        "hsl": [348.9, 69.1, 36.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#DA1D81",
        "fg": "#FFFFFF",
        "name": "Vivid cerise",
        "kebab": "vivid-cerise",
        "tone": "",
        "rgb": [218, 29, 129],
        "hsl": [328.3, 76.5, 48.4],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFA089",
        "fg": "#000000",
        "name": "Vivid tangerine",
        "kebab": "vivid-tangerine",
        "tone": "",
        "rgb": [255, 160, 137],
        "hsl": [11.7, 100, 76.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#9F00FF",
        "fg": "#FFFFFF",
        "name": "Vivid violet",
        "kebab": "vivid-violet",
        "tone": "",
        "rgb": [159, 0, 255],
        "hsl": [277.4, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#004242",
        "fg": "#FFFFFF",
        "name": "Warm black",
        "kebab": "warm-black",
        "tone": "",
        "rgb": [0, 66, 66],
        "hsl": [180, 100, 12.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#00FFFF",
        "fg": "#000000",
        "name": "Waterspout",
        "kebab": "waterspout",
        "tone": "",
        "rgb": [0, 255, 255],
        "hsl": [180, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#645452",
        "fg": "#FFFFFF",
        "name": "Wenge",
        "kebab": "wenge",
        "tone": "",
        "rgb": [100, 84, 82],
        "hsl": [6.7, 9.9, 35.7],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F5DEB3",
        "fg": "#000000",
        "name": "Wheat",
        "kebab": "wheat",
        "tone": "",
        "rgb": [245, 222, 179],
        "hsl": [39.1, 76.7, 83.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFFFFF",
        "fg": "#000000",
        "name": "White",
        "kebab": "white",
        "tone": "",
        "rgb": [255, 255, 255],
        "hsl": [0, 0, 100],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#F5F5F5",
        "fg": "#000000",
        "name": "White smoke",
        "kebab": "white-smoke",
        "tone": "",
        "rgb": [245, 245, 245],
        "hsl": [0, 0, 96.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FF43A4",
        "fg": "#000000",
        "name": "Wild Strawberry",
        "kebab": "wild-strawberry",
        "tone": "",
        "rgb": [255, 67, 164],
        "hsl": [329, 100, 63.1],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FC6C85",
        "fg": "#000000",
        "name": "Wild Watermelon",
        "kebab": "wild-watermelon",
        "tone": "",
        "rgb": [252, 108, 133],
        "hsl": [349.6, 96, 70.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#A2ADD0",
        "fg": "#000000",
        "name": "Wild blue yonder",
        "kebab": "wild-blue-yonder",
        "tone": "",
        "rgb": [162, 173, 208],
        "hsl": [225.7, 32.9, 72.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#722F37",
        "fg": "#FFFFFF",
        "name": "Wine",
        "kebab": "wine",
        "tone": "",
        "rgb": [114, 47, 55],
        "hsl": [352.8, 41.6, 31.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#C9A0DC",
        "fg": "#000000",
        "name": "Wisteria",
        "kebab": "wisteria",
        "tone": "",
        "rgb": [201, 160, 220],
        "hsl": [281, 46.2, 74.5],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#738678",
        "fg": "#FFFFFF",
        "name": "Xanadu",
        "kebab": "xanadu",
        "tone": "",
        "rgb": [115, 134, 120],
        "hsl": [135.8, 7.6, 48.8],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#0F4D92",
        "fg": "#FFFFFF",
        "name": "Yale Blue",
        "kebab": "yale-blue",
        "tone": "",
        "rgb": [15, 77, 146],
        "hsl": [211.6, 81.4, 31.6],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFFF00",
        "fg": "#000000",
        "name": "Yellow",
        "kebab": "yellow",
        "tone": "",
        "rgb": [255, 255, 0],
        "hsl": [60, 100, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#FFAE42",
        "fg": "#000000",
        "name": "Yellow Orange",
        "kebab": "yellow-orange",
        "tone": "",
        "rgb": [255, 174, 66],
        "hsl": [34.3, 100, 62.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#9ACD32",
        "fg": "#000000",
        "name": "Yellow green",
        "kebab": "yellow-green",
        "tone": "",
        "rgb": [154, 205, 50],
        "hsl": [79.7, 60.8, 50],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#0014A8",
        "fg": "#FFFFFF",
        "name": "Zaffre",
        "kebab": "zaffre",
        "tone": "",
        "rgb": [0, 20, 168],
        "hsl": [232.9, 100, 32.9],
        "groups": [],
        "aliases": []
    }, {
        "bg": "#2C1608",
        "fg": "#FFFFFF",
        "name": "Zinnwaldite brown",
        "kebab": "zinnwaldite-brown",
        "tone": "",
        "rgb": [44, 22, 8],
        "hsl": [23.3, 69.2, 10.2],
        "groups": [],
        "aliases": []
    }];
// endregion final

console.log('first: ' + final.length);
console.log('second: ' + second.length);

final.forEach((newItem, index) => {
    if (newItem.duplicated) {
        return;
    }
    const indexes = [] as Array<number>;
    let duplicated = 0;
    while (duplicated >= 0) {
        duplicated = final
            .filter(f => !f.duplicated)
            .findIndex((f, i) => f.bg === newItem.bg && index !== i);
        if (duplicated >= 0) {
            if (indexes.includes(duplicated)) {
                duplicated = -1;
            }
            else {
                indexes.push(duplicated);
                // console.log(`${index} - ${duplicated}`);
                const found = final[duplicated];
                found.duplicated = true;
                if (!newItem.fg && found.fg) {
                    newItem.fg = found.fg;
                }
                if (!newItem.tone && found.tone) {
                    newItem.tone = found.tone;
                }
                if (found.groups.length > 0) {
                    found.groups.forEach(g => {
                        if (!newItem.groups.includes(g)) {
                            newItem.groups.push(g);
                        }
                    });
                }
                if (newItem.kebab !== found.kebab) {
                    if (!newItem.aliases.includes(found.kebab)) {
                        newItem.aliases.push(found.kebab);
                    }
                }
                if (found.aliases.length > 0) {
                    found.aliases.forEach(a => {
                        if (!newItem.aliases.includes(a)) {
                            newItem.aliases.push(a);
                        }
                    });
                }
            }
        }
    }
});

const filtered = final.filter(f => !f.duplicated);
second.forEach((oldItem, index) => {
    const duplicated = final
        .filter(f => !f.duplicated)
        .findIndex(f => f.bg === oldItem.bg);
    if (duplicated >= 0) {
        const newItem = final[duplicated];
        if (!newItem.fg && oldItem.fg) {
            newItem.fg = oldItem.fg;
        }
        if (!newItem.tone && oldItem.tone) {
            newItem.tone = oldItem.tone;
        }
        if (oldItem.groups.length > 0) {
            oldItem.groups.forEach(g => {
                if (!newItem.groups.includes(g)) {
                    newItem.groups.push(g);
                }
            });
        }
        if (newItem.kebab !== oldItem.kebab) {
            if (!newItem.aliases.includes(oldItem.kebab)) {
                newItem.aliases.push(oldItem.kebab);
            }
        }
        if (oldItem.aliases.length > 0) {
            oldItem.aliases.forEach(a => {
                if (!newItem.aliases.includes(a)) {
                    newItem.aliases.push(a);
                }
            });
        }
    }
});

console.log('filtered: ' + filtered.length);
console.log(JSON.stringify(filtered));
