"""Open-licence (OFL) fonts for the templates, fetched from a pinned google/fonts commit.

Bundling the fonts makes renders identical on every machine; fetching them (instead of committing
~12 MB of binaries) keeps the repo small. Hashes guard against a changed upstream file.
"""

import hashlib
import urllib.parse
import urllib.request
from pathlib import Path

DIR = Path(__file__).parent / "fonts"
COMMIT = "47d54ca1ebb14fd864695f1d39dc734f39017c33"

# local name: (path in google/fonts, sha256)
FONTS: dict[str, tuple[str, str]] = {
    "Caveat.ttf": ("ofl/caveat/Caveat[wght].ttf", "0bdb6b660482d31531b3945849fba5916b3ef8695da7024a9e6b9ee3c4157988"),
    "CourierPrime-Bold.ttf": ("ofl/courierprime/CourierPrime-Bold.ttf", "ff1f38786c849d1c41fa8e447960abdb2bd75fdfb0cfcdeb524fad65a5af3638"),
    "CourierPrime-Regular.ttf": ("ofl/courierprime/CourierPrime-Regular.ttf", "72f793376f8e2841656bf21d77a5de010f2929bd6956a22ee848ad0c7eb978af"),
    "DancingScript.ttf": ("ofl/dancingscript/DancingScript[wght].ttf", "21808625578fe8d8cd10cb684be546dca077b27cd03a53a2f1ec11dc743c924c"),
    "IBMPlexMono-Bold.ttf": ("ofl/ibmplexmono/IBMPlexMono-Bold.ttf", "ac27abd6450a64dd94467580a02fe6235156d5b92f2926ebbc8e7489df64e0be"),
    "IBMPlexMono-Regular.ttf": ("ofl/ibmplexmono/IBMPlexMono-Regular.ttf", "6a3412f058c7d8dfd9170c41e85ade48e5156ecb89356110ca57a0a27734af46"),
    "Inter.ttf": ("ofl/inter/Inter[opsz,wght].ttf", "29160a80ff49ddcab2c97711247e08b1fab27a484a329ce8b813d820dc559031"),
    "Lato-Bold.ttf": ("ofl/lato/Lato-Bold.ttf", "8a0aace75d33794eece4b28187bfc1df0bbd2888b5d8a56e01788c8d65d16be1"),
    "Lato-Regular.ttf": ("ofl/lato/Lato-Regular.ttf", "d636e4683231f931eda222d588e944d082bfd3bdba02f928bee461c0f185b251"),
    "NotoSansDevanagari.ttf": ("ofl/notosansdevanagari/NotoSansDevanagari[wdth,wght].ttf", "14ec4af41f27482216d1c2229f417ff9b1425e1babb014e57d1d40d03229853e"),
    "NotoSerif.ttf": ("ofl/notoserif/NotoSerif[wdth,wght].ttf", "4d8e6761424656867019081a1a01336f3cb086982682698714054fc33f782713"),
    "OpenSans.ttf": ("ofl/opensans/OpenSans[wdth,wght].ttf", "36643644f318a812aab2d2ed3bb98f8cf0872527f835fe9398d95fe6b9adb878"),
    "Oswald.ttf": ("ofl/oswald/Oswald[wght].ttf", "5b38c246e255a12f5712d640d56bcced0472466fc68983d2d0410ec0457c2817"),
    "PT_Sans-Narrow-Web-Bold.ttf": ("ofl/ptsansnarrow/PT_Sans-Narrow-Web-Bold.ttf", "e69d83bcf5bd647892b4e2b22f5098dabd55c989413513197722fc156fb9f00e"),
    "PT_Sans-Narrow-Web-Regular.ttf": ("ofl/ptsansnarrow/PT_Sans-Narrow-Web-Regular.ttf", "4102edda03059163771869d258df54ac8563c408fa6e9ef75b2ddc85eabea6f4"),
    "Roboto.ttf": ("ofl/roboto/Roboto[wdth,wght].ttf", "d7598e12c5dbef095ff8272cfc55da0250bd07fbdecbac8a530b9b277872a134"),
    "SourceSans3.ttf": ("ofl/sourcesans3/SourceSans3[wght].ttf", "042fe2cc0b933e328410d7acbd0aa6a1873dca5aef81875f4bc214b08825c7b9"),
}  # fmt: skip


def ensure_fonts() -> Path:
    DIR.mkdir(exist_ok=True)
    for name, (path, sha) in FONTS.items():
        target = DIR / name
        if target.exists() and hashlib.sha256(target.read_bytes()).hexdigest() == sha:
            continue
        url = f"https://raw.githubusercontent.com/google/fonts/{COMMIT}/{urllib.parse.quote(path)}"
        with urllib.request.urlopen(url, timeout=60) as r:
            data = r.read()
        if hashlib.sha256(data).hexdigest() != sha:
            raise RuntimeError(f"Checksum mismatch for {name}")
        target.write_bytes(data)
    return DIR
