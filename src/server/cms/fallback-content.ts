import type { AppLocale } from "@/i18n/routing";
import { appTheme } from "@/theme/theme";
import type {
  CmsBlogPost,
  CmsDestination,
  CmsImage,
  CmsPromotion,
  CmsTourPackage,
} from "./types";

const P = appTheme.illustrationPalette;

const svgDataImage = (bgFrom: string, bgTo: string, label: string): CmsImage => {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='1200' height='750' viewBox='0 0 1200 750'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0%' stop-color='${bgFrom}'/><stop offset='100%' stop-color='${bgTo}'/></linearGradient></defs><rect width='1200' height='750' fill='url(#g)'/><circle cx='980' cy='160' r='110' fill='${P.sunGlow}'/><path d='M0 560 L300 380 L560 510 L860 320 L1200 500 L1200 750 L0 750 Z' fill='${P.ridgeShadow}'/></svg>`;
  return {
    url: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`,
    alt: label,
    width: 1200,
    height: 750,
  };
};

interface LocalizedText {
  en: string;
  id: string;
}

const pick = (text: LocalizedText, locale: AppLocale): string => text[locale];

export function getFallbackPromotions(locale: AppLocale): CmsPromotion[] {
  return [
    {
      id: "promo-dry-season-early-bird",
      slug: "dry-season-early-bird",
      locale,
      status: "published",
      eyebrow: pick({ en: "Indonesia Epic exclusive", id: "Eksklusif Indonesia Epic" }, locale),
      highlightLabel: pick({ en: "Up to 15% off", id: "Hemat hingga 15%" }, locale),
      title: pick({ en: "Dry season travel deals", id: "Promo musim kemarau" }, locale),
      summary: pick(
        { en: "Bromo, Ijen & highland departures", id: "Keberangkatan Bromo, Ijen & dataran tinggi" },
        locale,
      ),
      validUntilLabel: pick({ en: "Book by 30 May 2027", id: "Pesan s.d. 30 Mei 2027" }, locale),
      ctaLabel: pick({ en: "Book now", id: "Pesan sekarang" }, locale),
      href: "/packages/bromo-sunrise",
      tone: "brand",
    },
    {
      id: "promo-komodo-cabin-perk",
      slug: "komodo-cabin-perk",
      locale,
      status: "published",
      eyebrow: pick({ en: "Sail together", id: "Berlayar bersama" }, locale),
      highlightLabel: pick({ en: "Free harbor transfer", id: "Gratis antar-jemput" }, locale),
      title: pick({ en: "Komodo phinisi perks", id: "Bonus pelayaran Komodo" }, locale),
      summary: pick(
        { en: "Transfers, snorkel gear & more", id: "Antar-jemput, alat snorkel & lainnya" },
        locale,
      ),
      validUntilLabel: pick({ en: "2+ travelers", id: "Min. 2 peserta" }, locale),
      ctaLabel: pick({ en: "Explore deals", id: "Lihat promo" }, locale),
      href: "/packages/komodo-phinisi-sailing",
      tone: "warm",
    },
    {
      id: "promo-bali-midweek",
      slug: "bali-midweek-escape",
      locale,
      status: "published",
      eyebrow: pick({ en: "Quieter trails", id: "Rute tenang" }, locale),
      highlightLabel: pick({ en: "Flexible dates", id: "Jadwal fleksibel" }, locale),
      title: pick({ en: "Midweek Bali escapes", id: "Liburan tengah pekan Bali" }, locale),
      summary: pick(
        { en: "Ubud terraces & Nusa Penida", id: "Terasering Ubud & Nusa Penida" },
        locale,
      ),
      validUntilLabel: pick({ en: "Tue–Thu departures", id: "Jadwal Selasa–Kamis" }, locale),
      ctaLabel: pick({ en: "View trip", id: "Lihat paket" }, locale),
      href: "/packages/ubud-nusa-penida-escape",
      tone: "mint",
    },
  ];
}

export function getFallbackDestinations(locale: AppLocale): CmsDestination[] {
  return [
    {
      id: "dest-east-java",
      slug: "east-java-volcanoes",
      locale,
      status: "published",
      name: pick({ en: "East Java Highlands", id: "Dataran Tinggi Jawa Timur" }, locale),
      region: pick({ en: "Java", id: "Jawa" }, locale),
      tagline: pick(
        {
          en: "Dawn over smoking calderas, turquoise crater lakes, and highland waterfalls.",
          id: "Fajar di atas kaldera aktif, danau kawah biru toska, dan air terjun pegunungan.",
        },
        locale,
      ),
      description: pick(
        {
          en: "Home to the Tengger caldera and Mount Ijen, East Java pairs dramatic volcanic landscapes with cool mountain villages and plantation heritage.",
          id: "Rumah bagi kaldera Tengger dan Kawah Ijen, Jawa Timur memadukan lanskap vulkanik dramatis dengan desa pegunungan sejuk dan warisan perkebunan.",
        },
        locale,
      ),
      highlights:
        locale === "id"
          ? ["Matahari terbit Penanjakan & Lautan Pasir Bromo", "Fenomena api biru & danau asam Kawah Ijen", "Air Terjun Tumpak Sewu"]
          : ["Mount Bromo sea-of-sand sunrise", "Ijen crater rim & turquoise lake", "Tumpak Sewu tiered waterfall"],
      heroImage: svgDataImage(P.volcanoDark, P.volcanoAmber, "East Java Volcanoes"),
    },
    {
      id: "dest-komodo",
      slug: "komodo-flores",
      locale,
      status: "published",
      name: pick({ en: "Komodo & Flores", id: "Komodo & Flores" }, locale),
      region: pick({ en: "East Nusa Tenggara", id: "Nusa Tenggara Timur" }, locale),
      tagline: pick(
        {
          en: "Phinisi liveaboards, rose-tinted coves, and manta-rich channels.",
          id: "Pelayaran phinisi, pantai pasir merah muda, dan selat tempat pari manta berenang.",
        },
        locale,
      ),
      description: pick(
        {
          en: "Sail through Komodo National Park aboard traditional wooden schooners to hike savanna ridges on Padar and snorkel pristine coral gardens.",
          id: "Berlayar melintasi Taman Nasional Komodo dengan kapal kayu phinisi menuju bukit sabana Pulau Padar dan terumbu karang jernih.",
        },
        locale,
      ),
      highlights:
        locale === "id"
          ? ["Puncak tiga teluk Pulau Padar", "Trekking komodo bersama ranger resmi", "Snorkeling Manta Point & Taka Makassar"]
          : ["Padar Island three-bay summit", "Ranger-led Komodo dragon walk", "Manta Point & Taka Makassar sandbar"],
      heroImage: svgDataImage(P.komodoDeep, P.komodoTeal, "Komodo National Park"),
    },
    {
      id: "dest-bali",
      slug: "bali-nusa-penida",
      locale,
      status: "published",
      name: pick({ en: "Bali & Nusa Islands", id: "Bali & Kepulauan Nusa" }, locale),
      region: pick({ en: "Bali", id: "Bali" }, locale),
      tagline: pick(
        {
          en: "UNESCO subak rice terraces, sea temples, and limestone island cliffs.",
          id: "Terasering sawah subak UNESCO, pura tepi laut, dan tebing kapur Nusa Penida.",
        },
        locale,
      ),
      description: pick(
        {
          en: "Beyond Bali's southern beaches lie misty highland lakes, artisan valleys around Ubud, and sheer coastal headlands across the Badung Strait.",
          id: "Lebih dari sekadar pantai selatan, Bali menyimpan danau pegunungan berkabut, lembah seni Ubud, dan tebing megah di seberang Selat Badung.",
        },
        locale,
      ),
      highlights:
        locale === "id"
          ? ["Pedesaan budaya Ubud & Jatiluwih", "Tebing Kelingking & Broken Beach", "Snorkeling Crystal Bay"]
          : ["Ubud artisan valleys & Jatiluwih terraces", "Kelingking headland & Broken Beach", "Crystal Bay reef drift"],
      heroImage: svgDataImage(P.baliForest, P.baliEmerald, "Bali and Nusa Penida"),
    },
    {
      id: "dest-raja-ampat",
      slug: "raja-ampat",
      locale,
      status: "published",
      name: pick({ en: "Raja Ampat", id: "Raja Ampat" }, locale),
      region: pick({ en: "Southwest Papua", id: "Papua Barat Daya" }, locale),
      tagline: pick(
        {
          en: "Karst lagoons at the heart of Earth's richest marine biodiversity.",
          id: "Laguna karst di jantung keanekaragaman hayati laut terkaya di dunia.",
        },
        locale,
      ),
      description: pick(
        {
          en: "Over a thousand jungle-draped islets shelter calm turquoise lagoons, endemic birds of paradise, and vibrant coral walls.",
          id: "Lebih dari seribu pulau karst berhutan tropis menaungi laguna jernih, burung cenderawasih endemik, dan dinding karang warna-warni.",
        },
        locale,
      ),
      highlights:
        locale === "id"
          ? ["Panorama gugusan karst Piaynemo", "Terumbu karang Selat Dampier", "Pengamatan burung cenderawasih pagi hari"]
          : ["Piaynemo karst viewpoint", "Dampier Strait coral gardens", "Dawn bird-of-paradise trek"],
      heroImage: svgDataImage(P.rajaNavy, P.rajaCyan, "Raja Ampat Lagoons"),
    },
  ];
}

export function getFallbackPackages(locale: AppLocale): CmsTourPackage[] {
  return [
    {
      id: "101",
      slug: "bromo-sunrise",
      locale,
      status: "published",
      title: pick(
        { en: "Bromo & Ijen Crater Highland Expedition", id: "Ekspedisi Bromo & Kawah Ijen" },
        locale,
      ),
      destinationSlug: "east-java-volcanoes",
      destinationName: pick({ en: "East Java Highlands", id: "Dataran Tinggi Jawa Timur" }, locale),
      durationDays: 3,
      durationNights: 2,
      summary: pick(
        {
          en: "4x4 caldera crossing at Mount Bromo followed by a guided dawn ascent of Mount Ijen.",
          id: "Penjelajahan kaldera Bromo dengan 4x4 dilanjutkan pendakian fajar ke Kawah Ijen.",
        },
        locale,
      ),
      description: pick(
        {
          en: "Designed for photographers and active travelers, this 3-day overland route connects Surabaya and Banyuwangi via Java's two most iconic volcanic landscapes with comfortable highland lodges.",
          id: "Dirancang bagi pecinta alam dan fotografi, perjalanan darat 3 hari ini menghubungkan Surabaya hingga Banyuwangi melewati dua gunung berapi paling ikonik di Jawa dengan penginapan pegunungan yang nyaman.",
        },
        locale,
      ),
      meetingPoint: pick(
        { en: "Juanda International Airport (SUB), Surabaya — 09:00 WIB", id: "Bandara Internasional Juanda (SUB), Surabaya — 09.00 WIB" },
        locale,
      ),
      inclusions:
        locale === "id"
          ? ["Transportasi AC privat & Jeep 4x4 Bromo", "2 malam hotel bintang 4", "Tiket taman nasional & pemandu lokal", "Masker respirator standar Kawah Ijen"]
          : ["Private AC vehicle & Bromo 4x4 Jeep", "2 nights highland 4-star lodges", "National park permits & licensed guides", "Ijen respirator mask rental"],
      exclusions:
        locale === "id"
          ? ["Tiket pesawat menuju Surabaya / dari Banyuwangi", "Pengeluaran pribadi & asuransi perjalanan"]
          : ["Flights to Surabaya / from Banyuwangi", "Personal expenses & travel insurance"],
      itinerary: [
        {
          dayNumber: 1,
          title: pick({ en: "Surabaya Arrival & Tengger Highlands", id: "Penjemputan Surabaya & Dataran Tinggi Tengger" }, locale),
          summary: pick(
            { en: "Meet at Surabaya airport and ascend into the cool Tengger caldera rim for sunset views.", id: "Penjemputan di Bandara Juanda lalu naik menuju tepi kaldera Tengger untuk menikmati senja." },
            locale,
          ),
          meals: locale === "id" ? "Makan siang, Makan malam" : "Lunch, Dinner",
          accommodation: "Lava View Lodge / Jiwa Jawa Resort Bromo",
        },
        {
          dayNumber: 2,
          title: pick({ en: "Bromo Sunrise Crossing & Drive to Licin", id: "Sunrise Bromo & Perjalanan ke Banyuwangi" }, locale),
          summary: pick(
            { en: "Pre-dawn 4x4 ride to King Kong Hill, walk the crater rim, then transfer east to the foothills of Mount Ijen.", id: "Perjalanan dini hari dengan Jeep 4x4 ke Bukit King Kong, mendaki kawah Bromo, lalu menuju kaki Gunung Ijen." },
            locale,
          ),
          meals: locale === "id" ? "Sarapan, Makan siang" : "Breakfast, Lunch",
          accommodation: "Dialoog / Ketapang Indah Banyuwangi",
        },
        {
          dayNumber: 3,
          title: pick({ en: "Mount Ijen Crater Lake & Ketapang Drop-off", id: "Danau Kawah Ijen & Pengantaran Akhir" }, locale),
          summary: pick(
            { en: "Early hike to the turquoise crater rim, breakfast back at the resort, and drop-off at Banyuwangi airport or Bali ferry.", id: "Pendakian pagi ke bibir Kawah Ijen, kembali ke hotel untuk sarapan, lalu pengantaran ke Bandara Banyuwangi atau Pelabuhan Ketapang." },
            locale,
          ),
          meals: locale === "id" ? "Sarapan" : "Breakfast",
          accommodation: null,
        },
      ],
      heroImage: svgDataImage(P.slateDark, P.volcanoEmber, "Bromo Sunrise"),
      gallery: [
        svgDataImage(P.slateDark, P.volcanoEmber, "Mount Bromo Caldera"),
        svgDataImage(P.craterTeal, P.craterBlue, "Ijen Crater Lake"),
      ],
    },
    {
      id: "102",
      slug: "komodo-phinisi-sailing",
      locale,
      status: "published",
      title: pick(
        { en: "Komodo Islands 4D3N Phinisi Voyage", id: "Pelayaran Phinisi Taman Nasional Komodo 4H3M" },
        locale,
      ),
      destinationSlug: "komodo-flores",
      destinationName: pick({ en: "Komodo & Flores", id: "Komodo & Flores" }, locale),
      durationDays: 4,
      durationNights: 3,
      summary: pick(
        {
          en: "Cruise Labuan Bajo, Padar, Pink Beach, and Manta Point aboard an en-suite wooden phinisi.",
          id: "Jelajahi Labuan Bajo, Pulau Padar, Pink Beach, dan Manta Point dengan kapal phinisi kabin ber-AC.",
        },
        locale,
      ),
      description: pick(
        {
          en: "Spend four unhurried days island-hopping through Komodo National Park with full-board chef meals, snorkeling tenders, and ranger-guided wildlife walks.",
          id: "Nikmati empat hari berlayar santai melintasi gugusan pulau Taman Nasional Komodo lengkap dengan hidangan koki di atas kapal, peralatan snorkeling, dan pendampingan ranger.",
        },
        locale,
      ),
      meetingPoint: pick(
        { en: "Komodo Airport (LBJ), Labuan Bajo — 10:30 WITA", id: "Bandara Komodo (LBJ), Labuan Bajo — 10.30 WITA" },
        locale,
      ),
      inclusions:
        locale === "id"
          ? ["3 malam kabin ber-AC di kapal phinisi", "Makan penuh & kudapan harian", "Alat snorkeling & sekoci", "Antar-jemput bandara Labuan Bajo"]
          : ["3 nights AC cabin aboard wooden phinisi", "Full-board meals & refreshments", "Snorkeling gear & tender dinghy", "Labuan Bajo airport transfers"],
      exclusions:
        locale === "id"
          ? ["Tiket pesawat ke/dari Labuan Bajo", "Tipping kru kapal"]
          : ["Domestic flights to/from Labuan Bajo", "Crew gratuities"],
      itinerary: [
        {
          dayNumber: 1,
          title: pick({ en: "Embarkation & Kelor–Kalong Sunset", id: "Embarkasi Labuan Bajo & Senja Pulau Kalong" }, locale),
          summary: pick(
            { en: "Board in Labuan Bajo harbor, snorkel Manjarite reef, and watch flying foxes at dusk off Kalong Island.", id: "Naik kapal di Pelabuhan Labuan Bajo, snorkeling di Manjarite, dan menyaksikan ribuan kalong saat matahari terbenam." },
            locale,
          ),
          meals: locale === "id" ? "Makan siang, Makan malam" : "Lunch, Dinner",
          accommodation: "Phinisi Liveaboard Cabin",
        },
        {
          dayNumber: 2,
          title: pick({ en: "Padar Summit, Pink Beach & Komodo Walk", id: "Puncak Padar, Pink Beach & Trekking Komodo" }, locale),
          summary: pick(
            { en: "Climb Padar for sunrise, relax on Pink Beach, and trek with park rangers to spot Komodo dragons.", id: "Mendaki Pulau Padar saat fajar, bersantai di Pink Beach, dan trekking bersama ranger melihat komodo." },
            locale,
          ),
          meals: locale === "id" ? "Sarapan, Makan siang, Makan malam" : "Breakfast, Lunch, Dinner",
          accommodation: "Phinisi Liveaboard Cabin",
        },
        {
          dayNumber: 3,
          title: pick({ en: "Taka Makassar & Manta Point Drift", id: "Taka Makassar & Snorkeling Manta Point" }, locale),
          summary: pick(
            { en: "Swim over white-sand Taka Makassar, drift with reef mantas, and snorkel turtle-filled Siaba Besar.", id: "Berenang di gosong pasir Taka Makassar, bertemu pari manta, dan snorkeling bersama penyu di Siaba Besar." },
            locale,
          ),
          meals: locale === "id" ? "Sarapan, Makan siang, Makan malam" : "Breakfast, Lunch, Dinner",
          accommodation: "Phinisi Liveaboard Cabin",
        },
        {
          dayNumber: 4,
          title: pick({ en: "Kanawa Reef & Return to Labuan Bajo", id: "Pulau Kanawa & Kembali ke Labuan Bajo" }, locale),
          summary: pick(
            { en: "Morning reef swim at Kanawa before docking at Labuan Bajo by noon for afternoon flights.", id: "Snorkeling pagi di Pulau Kanawa sebelum bersandar kembali di Labuan Bajo siang hari." },
            locale,
          ),
          meals: locale === "id" ? "Sarapan, Makan siang" : "Breakfast, Lunch",
          accommodation: null,
        },
      ],
      heroImage: svgDataImage(P.komodoDeep, P.komodoAqua, "Komodo Phinisi"),
      gallery: [svgDataImage(P.komodoDeep, P.komodoAqua, "Padar Bays")],
    },
    {
      id: "103",
      slug: "ubud-nusa-penida-escape",
      locale,
      status: "published",
      title: pick(
        { en: "Ubud Culture & Nusa Penida Coastal Escape", id: "Eksplorasi Budaya Ubud & Pesisir Nusa Penida" },
        locale,
      ),
      destinationSlug: "bali-nusa-penida",
      destinationName: pick({ en: "Bali & Nusa Islands", id: "Bali & Kepulauan Nusa" }, locale),
      durationDays: 5,
      durationNights: 4,
      summary: pick(
        {
          en: "Combine Ubud's subak valleys and water temples with two days exploring Nusa Penida's dramatic west and east coasts.",
          id: "Padukan lembah sawah dan pura tirta Ubud dengan dua hari menjelajahi tebing pesisir Nusa Penida.",
        },
        locale,
      ),
      description: pick(
        {
          en: "A balanced five-day Bali itinerary pairing inland cultural walks and culinary workshops with fast-boat island adventures across Nusa Penida.",
          id: "Rangkaian lima hari seimbang yang memadukan jalan pagi di persawahan Ubud, lokakarya kuliner Bali, serta penyeberangan cepat ke Nusa Penida.",
        },
        locale,
      ),
      meetingPoint: pick(
        { en: "I Gusti Ngurah Rai International Airport (DPS), Bali — 12:00 WITA", id: "Bandara Internasional I Gusti Ngurah Rai (DPS), Bali — 12.00 WITA" },
        locale,
      ),
      inclusions:
        locale === "id"
          ? ["4 malam boutique resort di Ubud & Nusa Penida", "Tiket fast boat pulang-pergi Sanur–Penida", "Transportasi privat & pemandu wisata"]
          : ["4 nights boutique resorts in Ubud & Nusa Penida", "Return fast-boat transfers Sanur–Penida", "Private driver-guide & entrance fees"],
      exclusions:
        locale === "id"
          ? ["Tiket pesawat ke/dari Bali", "Makan malam bebas di Ubud"]
          : ["Flights to/from Bali", "Independent dinners in Ubud"],
      itinerary: [
        {
          dayNumber: 1,
          title: pick({ en: "Arrival & Ubud Ridge Walk", id: "Kedatangan Bali & Bukit Campuhan Ubud" }, locale),
          summary: pick({ en: "Airport pickup, transfer to Ubud, and late-afternoon Campuhan Ridge walk.", id: "Penjemputan bandara menuju Ubud dilanjutkan jalan sore di Bukit Campuhan." }, locale),
          meals: locale === "id" ? "Makan malam sambutan" : "Welcome dinner",
          accommodation: "Ubud Valley Boutique Resort",
        },
        {
          dayNumber: 2,
          title: pick({ en: "Jatiluwih UNESCO Terraces & Highland Temples", id: "Terasering Jatiluwih & Pura Pegunungan" }, locale),
          summary: pick({ en: "Guided walk through UNESCO-listed subak canals, coffee farm visit, and Ulun Danu Bratan.", id: "Menyusuri saluran irigasi subak Jatiluwih, kebun kopi pegunungan, dan Pura Ulun Danu Bratan." }, locale),
          meals: locale === "id" ? "Sarapan, Makan siang" : "Breakfast, Lunch",
          accommodation: "Ubud Valley Boutique Resort",
        },
        {
          dayNumber: 3,
          title: pick({ en: "Fast Boat to Nusa Penida West Coast", id: "Menyeberang ke Pesisir Barat Nusa Penida" }, locale),
          summary: pick({ en: "Morning boat from Sanur, visit Kelingking cliff, Angel's Billabong, and sunset at Crystal Bay.", id: "Penyeberangan pagi dari Sanur, mengunjungi Tebing Kelingking, Angel's Billabong, dan senja di Crystal Bay." }, locale),
          meals: locale === "id" ? "Sarapan, Makan siang" : "Breakfast, Lunch",
          accommodation: "Penida Cliffside Bungalows",
        },
        {
          dayNumber: 4,
          title: pick({ en: "Diamond Beach & Return to Southern Bali", id: "Diamond Beach & Kembali ke Bali" }, locale),
          summary: pick({ en: "Explore Atuh and Diamond Beach headlands before afternoon boat back to mainland Bali.", id: "Menjelajahi Pantai Atuh dan Diamond Beach sebelum kembali ke daratan Bali sore hari." }, locale),
          meals: locale === "id" ? "Sarapan, Makan siang" : "Breakfast, Lunch",
          accommodation: "Sanur Beachfront Hotel",
        },
        {
          dayNumber: 5,
          title: pick({ en: "Sanur Sunrise & Airport Transfer", id: "Pagi Pantai Sanur & Pengantaran Bandara" }, locale),
          summary: pick({ en: "Leisurely beachfront breakfast and private transfer to DPS airport.", id: "Sarapan santai di tepi Pantai Sanur dan pengantaran privat ke Bandara Ngurah Rai." }, locale),
          meals: locale === "id" ? "Sarapan" : "Breakfast",
          accommodation: null,
        },
      ],
      heroImage: svgDataImage(P.baliJade, P.baliMint, "Ubud and Nusa Penida"),
      gallery: [svgDataImage(P.baliJade, P.baliMint, "Nusa Penida Coast")],
    },
    {
      id: "104",
      slug: "raja-ampat-karst-odyssey",
      locale,
      status: "published",
      title: pick(
        { en: "Raja Ampat Karst Lagoons & Reef Odyssey", id: "Ekspedisi Laguna Karst & Terumbu Raja Ampat" },
        locale,
      ),
      destinationSlug: "raja-ampat",
      destinationName: pick({ en: "Raja Ampat", id: "Raja Ampat" }, locale),
      durationDays: 5,
      durationNights: 4,
      summary: pick(
        {
          en: "Stay in overwater eco-bungalows and explore Piaynemo, Arborek, and Dampier Strait reefs by speedboat.",
          id: "Menginap di eco-resort atas air sambil menjelajahi Piaynemo, Desa Arborek, dan terumbu Selat Dampier.",
        },
        locale,
      ),
      description: pick(
        {
          en: "Starting from Sorong, this five-day marine expedition combines iconic karst lookouts, community village visits, and world-renowned house reefs.",
          id: "Dimulai dari Sorong, ekspedisi bahari lima hari ini menggabungkan puncak gugusan pulau karst, kunjungan desa wisata Arborek, dan spot snorkeling kelas dunia.",
        },
        locale,
      ),
      meetingPoint: pick(
        { en: "Domine Eduard Osok Airport (SOQ), Sorong — 08:00 WIT", id: "Bandara Domine Eduard Osok (SOQ), Sorong — 08.00 WIT" },
        locale,
      ),
      inclusions:
        locale === "id"
          ? ["4 malam eco-lodge tepi laut di Waigeo", "Kapal cepat antar-pulau & tiket PIN Raja Ampat", "Makan penuh 3x sehari"]
          : ["4 nights overwater eco-lodge in Waigeo", "Inter-island speedboat & Raja Ampat marine park permit", "Full-board meals"],
      exclusions:
        locale === "id"
          ? ["Tiket pesawat ke/dari Sorong", "Sewa alat selam scuba"]
          : ["Flights to/from Sorong", "Scuba tank & dive gear rental"],
      itinerary: [
        {
          dayNumber: 1,
          title: pick({ en: "Sorong Ferry to Waisai & Eco-Lodge Check-in", id: "Penyeberangan Sorong–Waisai & Check-in Resort" }, locale),
          summary: pick({ en: "Transfer to Sorong harbor, cross to Waigeo Island, and snorkel the house reef.", id: "Transfer ke pelabuhan Sorong, menyeberang ke Pulau Waigeo, dan snorkeling di dermaga resort." }, locale),
          meals: locale === "id" ? "Makan siang, Makan malam" : "Lunch, Dinner",
          accommodation: "Waigeo Overwater Eco-Lodge",
        },
        {
          dayNumber: 2,
          title: pick({ en: "Piaynemo Karst Summit & Arborek Village", id: "Puncak Karst Piaynemo & Desa Wisata Arborek" }, locale),
          summary: pick({ en: "Climb wooden stairs over emerald lagoons at Piaynemo and snorkel Arborek jetty.", id: "Mendaki tangga kayu menuju panorama laguna Piaynemo dan snorkeling di dermaga Arborek." }, locale),
          meals: locale === "id" ? "Sarapan, Makan siang, Makan malam" : "Breakfast, Lunch, Dinner",
          accommodation: "Waigeo Overwater Eco-Lodge",
        },
        {
          dayNumber: 3,
          title: pick({ en: "Yenkoranu Reefs & Pasir Timbul Sandbar", id: "Terumbu Yenkoranu & Pasir Timbul" }, locale),
          summary: pick({ en: "Full-day reef excursion across the Dampier Strait finishing on a tidal white sandbar.", id: "Eksplorasi terumbu karang Selat Dampier sehari penuh ditutup bersantai di Pasir Timbul." }, locale),
          meals: locale === "id" ? "Sarapan, Makan siang, Makan malam" : "Breakfast, Lunch, Dinner",
          accommodation: "Waigeo Overwater Eco-Lodge",
        },
        {
          dayNumber: 4,
          title: pick({ en: "Red Bird of Paradise Forest Walk", id: "Pengamatan Cenderawasih Merah di Hutan Waigeo" }, locale),
          summary: pick({ en: "Dawn rainforest walk with local conservation guides followed by kayak lagoon exploration.", id: "Trekking fajar bersama pemandu konservasi lokal melihat cenderawasih merah lalu berkayak di laguna." }, locale),
          meals: locale === "id" ? "Sarapan, Makan siang, Makan malam" : "Breakfast, Lunch, Dinner",
          accommodation: "Waigeo Overwater Eco-Lodge",
        },
        {
          dayNumber: 5,
          title: pick({ en: "Return Crossing to Sorong", id: "Kembali ke Sorong & Pengantaran Bandara" }, locale),
          summary: pick({ en: "Morning transfer back to Sorong harbor and airport drop-off.", id: "Penyeberangan pagi kembali ke Sorong dan pengantaran ke bandara." }, locale),
          meals: locale === "id" ? "Sarapan" : "Breakfast",
          accommodation: null,
        },
      ],
      heroImage: svgDataImage(P.rajaNavy, P.rajaSky, "Raja Ampat Karst"),
      gallery: [svgDataImage(P.rajaNavy, P.rajaSky, "Piaynemo Lagoon")],
    },
    // Non-published fixtures verifying BR-1 filtering in tests and checkout guards:
    {
      id: "998",
      slug: "unpublished-draft-expedition",
      locale,
      status: "draft",
      title: "Draft Expedition (Never Public)",
      destinationSlug: "east-java-volcanoes",
      destinationName: "East Java Highlands",
      durationDays: 2,
      durationNights: 1,
      summary: "Internal editorial draft.",
      description: "Internal editorial draft.",
      meetingPoint: "TBD",
      inclusions: [],
      exclusions: [],
      itinerary: [],
      heroImage: svgDataImage(P.neutralDark, P.neutralMid, "Draft"),
      gallery: [],
    },
    {
      id: "999",
      slug: "retired-archived-tour",
      locale,
      status: "archived",
      title: "Archived Expedition (Never Public)",
      destinationSlug: "bali-nusa-penida",
      destinationName: "Bali & Nusa Islands",
      durationDays: 2,
      durationNights: 1,
      summary: "Archived tour.",
      description: "Archived tour.",
      meetingPoint: "TBD",
      inclusions: [],
      exclusions: [],
      itinerary: [],
      heroImage: svgDataImage(P.neutralDark, P.neutralMid, "Archived"),
      gallery: [],
    },
  ];
}

export function getFallbackBlogPosts(locale: AppLocale): CmsBlogPost[] {
  return [
    {
      id: "post-1",
      slug: "best-months-to-visit-komodo-and-east-java",
      locale,
      status: "published",
      title: pick(
        {
          en: "When to Go: Dry-Season Windows for Komodo Sailing & East Java Volcanoes",
          id: "Waktu Terbaik Berlibur: Musim Cerah untuk Komodo & Gunung Berapi Jawa Timur",
        },
        locale,
      ),
      excerpt: pick(
        {
          en: "How monsoon winds, sea visibility, and highland temperatures shape trip planning between April and November.",
          id: "Bagaimana arah angin musim, kejernihan laut, dan suhu pegunungan memengaruhi rencana perjalanan April hingga November.",
        },
        locale,
      ),
      contentHtml:
        locale === "id"
          ? "<p>Musim kemarau dari Mei hingga Oktober menawarkan langit cerah di kaldera Bromo sekaligus perairan tenang di Selat Komodo.</p><h2>Tips Persiapan</h2><ul><li>Bawa jaket hangat untuk suhu 8–12°C saat fajar di Penanjakan.</li><li>Pesan jadwal pelayaran minimal 4 minggu sebelum keberangkatan musim puncak Juli–Agustus.</li></ul>"
          : "<p>Indonesia's dry trade-wind window between May and October brings crisp starlit mornings on Mount Bromo and calm crossings through Komodo National Park.</p><h2>Planning Essentials</h2><ul><li>Pack a windproof mid-layer for 8–12°C pre-dawn temperatures on the Tengger rim.</li><li>Lock in liveaboard cabins at least four weeks ahead for July and August departures.</li></ul>",
      category: pick({ en: "Seasonal Planning", id: "Panduan Musim" }, locale),
      authorName: "Nadia Pratama",
      publishedAt: "2026-11-15T08:00:00.000Z",
      readingMinutes: 5,
      coverImage: svgDataImage(P.craterTeal, P.journalGold, "Seasonal Guide"),
    },
    {
      id: "post-2",
      slug: "packing-for-volcanic-sunrise-treks",
      locale,
      status: "published",
      title: pick(
        {
          en: "Field Checklist: Packing Light for Volcanic Sunrise Treks in Java",
          id: "Daftar Perlengkapan Ringkas untuk Pendakian Sunrise Gunung di Jawa",
        },
        locale,
      ),
      excerpt: pick(
        {
          en: "Footwear, layering, headlamps, and camera protection against fine volcanic ash.",
          id: "Pilihan alas kaki, lapisan pakaian hangat, senter kepala, dan pelindung kamera dari debu vulkanik.",
        },
        locale,
      ),
      contentHtml:
        locale === "id"
          ? "<p>Pendakian fajar di Bromo dan Ijen tidak memerlukan peralatan teknis berat, namun persiapan lapisan pakaian sangat menentukan kenyamanan Anda.</p><p>Gunakan sepatu bersol cengkeram baik dan simpan baterai cadangan di saku dalam agar tetap hangat.</p>"
          : "<p>Pre-dawn volcano ascents in East Java don't require technical mountaineering gear, yet smart layering makes all the difference when waiting for first light along windy ridges.</p><p>Choose trail shoes with lugged soles and keep spare camera batteries in an inner pocket against the chill.</p>",
      category: pick({ en: "Gear & Preparation", id: "Perlengkapan" }, locale),
      authorName: "Raka Wijaya",
      publishedAt: "2026-11-24T08:00:00.000Z",
      readingMinutes: 4,
      coverImage: svgDataImage(P.slateDark, P.journalOrange, "Packing Checklist"),
    },
  ];
}
