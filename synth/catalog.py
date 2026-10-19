"""Reference data for synthetic invoices: items with HSN/SAC and GST rates, places, names, banks.

GST rates are approximate and only meant to look realistic. They are NOT tax advice.
`old` = slab before GST 2.0, `new` = slab from 2025-09-22, when the 12% and 28% slabs were
largely folded into 5% / 18% and a 40% slab was added (GST Council, 56th meeting). Compensation
cess ended for non-tobacco goods on the same date.
"""

from dataclasses import dataclass
from datetime import date
from decimal import Decimal

GST_2_0 = date(2025, 9, 22)


@dataclass(frozen=True)
class Item:
    description: str
    hsn: str
    unit: str
    price: tuple[int, int]  # unit price range in rupees
    old: int  # GST % before GST 2.0
    new: int  # GST % from GST_2_0
    old_cess: int = 0  # compensation cess % before GST 2.0
    service: bool = False
    qty: tuple[int, int] = (1, 50)

    def gst_rate(self, on: date) -> Decimal:
        return Decimal(self.new if on >= GST_2_0 else self.old)

    def cess_rate(self, on: date) -> Decimal:
        return Decimal(0 if on >= GST_2_0 else self.old_cess)


ITEMS: list[Item] = [
    # Electronics & appliances
    Item("Laptop - Intel Core i5, 16GB RAM, 512GB SSD", "84713010", "NOS", (38000, 72000), 18, 18, qty=(1, 20)),
    Item("Laptop - AMD Ryzen 7, 16GB, 1TB SSD", "84713010", "NOS", (52000, 89000), 18, 18, qty=(1, 10)),
    Item("Desktop Computer Tower with Monitor", "84715000", "SET", (31000, 58000), 18, 18, qty=(1, 15)),
    Item("Smartphone 128GB", "85171300", "NOS", (9000, 32000), 18, 18, qty=(1, 40)),
    Item("LED Television 43 inch", "85287217", "NOS", (21000, 36000), 28, 18, qty=(1, 12)),
    Item("Split Air Conditioner 1.5 Ton 3 Star", "84151010", "NOS", (29000, 46000), 28, 18, qty=(1, 10)),
    Item("Dishwasher 12 Place Setting", "84221100", "NOS", (26000, 41000), 28, 18, qty=(1, 6)),
    Item("Refrigerator Double Door 260L", "84182100", "NOS", (22000, 34000), 18, 18, qty=(1, 8)),
    Item("Laser Printer Monochrome", "84433100", "NOS", (9500, 21000), 18, 18, qty=(1, 10)),
    Item("Printer Toner Cartridge", "84439959", "NOS", (1800, 5200), 18, 18, qty=(2, 40)),
    Item("Wireless Keyboard and Mouse Combo", "84716060", "SET", (900, 2600), 18, 18, qty=(2, 60)),
    Item("UPS 1 kVA Line Interactive", "85044010", "NOS", (3800, 7200), 18, 18, qty=(1, 20)),
    Item("CCTV Dome Camera 2MP", "85258900", "NOS", (1400, 3900), 18, 18, qty=(2, 40)),
    Item("Solar PV Module 540Wp Mono PERC", "85414300", "NOS", (11000, 16500), 12, 5, qty=(4, 60)),
    # Electricals & hardware
    Item("PVC Insulated Copper Wire 2.5 sq mm (90 m coil)", "85444999", "ROL", (2100, 3600), 18, 18, qty=(2, 80)),
    Item("Modular Switch 6A", "85365090", "PCS", (45, 160), 18, 18, qty=(20, 600)),
    Item("MCB 32A Double Pole", "85362030", "NOS", (380, 950), 18, 18, qty=(5, 120)),
    Item("Copper Tube 15 mm", "74111000", "MTR", (420, 780), 18, 18, qty=(10, 300)),
    Item("TMT Steel Bar Fe-500D 12 mm", "72142090", "KGS", (52, 74), 18, 18, qty=(500, 9000)),
    Item("Portland Pozzolana Cement 50 kg", "25232930", "BAG", (330, 430), 28, 18, qty=(50, 900)),
    Item("Synthetic Enamel Paint 20 L", "32081090", "NOS", (3600, 7400), 18, 18, qty=(2, 60)),
    Item("Office Chair High Back Mesh", "94013000", "NOS", (4200, 12500), 18, 18, qty=(1, 40)),
    Item("Steel Almirah 4 Shelves", "94032010", "NOS", (8500, 17500), 18, 18, qty=(1, 15)),
    Item("Plastic Moulded Chair", "94017100", "NOS", (420, 950), 18, 18, qty=(10, 200)),
    # Automotive
    Item("Two Wheeler Tyre 90/90-12", "40114000", "NOS", (1300, 2600), 28, 18, qty=(4, 100)),
    Item("Car Tyre 185/65 R15", "40111010", "NOS", (3800, 6900), 28, 18, qty=(4, 60)),
    Item("Brake Pad Set (Front)", "87083000", "SET", (650, 2400), 28, 18, qty=(4, 120)),
    Item("Motorcycle 125cc", "87112019", "NOS", (78000, 98000), 28, 18, qty=(1, 6)),
    Item("Passenger Car Petrol (below 1200 cc, under 4 m)", "87032191", "NOS", (520000, 780000), 28, 18, old_cess=1, qty=(1, 2)),
    Item("Tractor 45 HP", "87019290", "NOS", (640000, 820000), 12, 5, qty=(1, 2)),
    Item("Bicycle 26T Single Speed", "87120010", "NOS", (4800, 8900), 12, 5, qty=(2, 40)),
    # FMCG & food
    Item("Basmati Rice 25 kg Bag (Branded)", "10063020", "BAG", (1650, 3100), 5, 5, qty=(5, 200)),
    Item("Whole Wheat Atta 10 kg (Packaged)", "11010000", "BAG", (360, 520), 5, 5, qty=(10, 400)),
    Item("Sugar S-30", "17019990", "QTL", (3600, 4400), 5, 5, qty=(5, 120)),
    Item("CTC Tea 1 kg Pack", "09024020", "PKT", (340, 620), 5, 5, qty=(10, 400)),
    Item("Refined Sunflower Oil 15 L Tin", "15121910", "TIN", (1850, 2600), 5, 5, qty=(5, 200)),
    Item("Pure Cow Ghee 1 L", "04059020", "LTR", (520, 690), 12, 5, qty=(10, 300)),
    Item("Toilet Soap 100 g (Pack of 4)", "34011110", "PKT", (110, 190), 18, 5, qty=(24, 1200)),
    Item("Toothpaste 150 g", "33061020", "NOS", (85, 140), 18, 5, qty=(24, 1200)),
    Item("Shampoo 340 ml", "33051090", "NOS", (180, 340), 18, 5, qty=(24, 600)),
    Item("Glucose Biscuits (Carton of 96)", "19053100", "CTN", (480, 760), 18, 5, qty=(5, 300)),
    Item("Milk Chocolate Bar 50 g (Box of 24)", "18063200", "BOX", (620, 980), 18, 5, qty=(5, 200)),
    Item("Aerated Soft Drink 750 ml (Case of 24)", "22021010", "CTN", (690, 980), 28, 40, old_cess=12, qty=(5, 300)),
    Item("Fresh Tomatoes", "07020000", "KGS", (18, 46), 0, 0, qty=(50, 2000)),
    Item("Toned Milk (Loose)", "04012000", "LTR", (48, 58), 0, 0, qty=(50, 2000)),
    # Textiles & pharma
    Item("Cotton Shirting Fabric 58 inch", "52083290", "MTR", (95, 260), 5, 5, qty=(50, 3000)),
    Item("Polyester Suiting Fabric", "55151190", "MTR", (140, 380), 5, 5, qty=(50, 2500)),
    Item("Men's Cotton Shirt", "62052000", "PCS", (380, 950), 5, 5, qty=(10, 400)),
    Item("Paracetamol 500 mg Tablets (Strip of 15)", "30049099", "STRIP", (14, 32), 12, 5, qty=(100, 5000)),
    Item("Amoxicillin 500 mg Capsules (Strip of 10)", "30041030", "STRIP", (55, 120), 12, 5, qty=(50, 3000)),
    Item("Nitrile Examination Gloves (Box of 100)", "40151900", "BOX", (380, 720), 12, 5, qty=(10, 400)),
    Item("Urea Fertiliser 45 kg Bag", "31021000", "BAG", (240, 270), 5, 5, qty=(20, 800)),
    Item("Printed Books - Reference", "49011010", "NOS", (180, 1450), 0, 0, qty=(5, 300)),
    # Services (SAC)
    Item("Software Development Services", "998314", "HRS", (1200, 4500), 18, 18, service=True, qty=(8, 400)),
    Item("IT Consulting Services", "998311", "HRS", (1800, 6500), 18, 18, service=True, qty=(4, 120)),
    Item("Annual Maintenance Contract - Computer Hardware", "998713", "NOS", (12000, 145000), 18, 18, service=True, qty=(1, 3)),
    Item("Statutory Audit Fees", "998221", "NOS", (35000, 450000), 18, 18, service=True, qty=(1, 1)),
    Item("Legal Advisory Services", "998213", "NOS", (15000, 250000), 18, 18, service=True, qty=(1, 2)),
    Item("Digital Advertising Campaign", "998361", "NOS", (25000, 380000), 18, 18, service=True, qty=(1, 3)),
    Item("Manpower Supply Services (per person-month)", "998519", "NOS", (18000, 42000), 18, 18, service=True, qty=(2, 60)),
    Item("Office Space Rent (Commercial)", "997212", "MONTH", (45000, 380000), 18, 18, service=True, qty=(1, 3)),
    Item("Repair and Maintenance of Machinery", "998729", "NOS", (2500, 95000), 18, 18, service=True, qty=(1, 4)),
    Item("Courier Services", "996812", "NOS", (90, 1800), 18, 18, service=True, qty=(5, 400)),
    Item("Hotel Accommodation (Room Tariff below Rs 7,500)", "996311", "NIGHT", (2400, 7200), 12, 5, service=True, qty=(1, 12)),
    Item("Catering Services for Corporate Event", "996334", "PLATE", (450, 1800), 18, 18, service=True, qty=(20, 600)),
]  # fmt: skip

# (state code, state name for addresses, cities, pincode prefix)
PLACES: list[tuple[str, str, list[str], str]] = [
    ("01", "Jammu and Kashmir", ["Srinagar", "Jammu"], "19"),
    ("02", "Himachal Pradesh", ["Shimla", "Baddi", "Solan"], "17"),
    ("03", "Punjab", ["Ludhiana", "Amritsar", "Jalandhar", "Mohali"], "14"),
    ("04", "Chandigarh", ["Chandigarh"], "160"),
    ("05", "Uttarakhand", ["Dehradun", "Haridwar", "Rudrapur"], "24"),
    ("06", "Haryana", ["Gurugram", "Faridabad", "Panipat", "Manesar"], "12"),
    ("07", "Delhi", ["New Delhi", "Delhi"], "110"),
    ("08", "Rajasthan", ["Jaipur", "Jodhpur", "Udaipur", "Bhiwadi"], "30"),
    ("09", "Uttar Pradesh", ["Noida", "Lucknow", "Kanpur", "Ghaziabad", "Agra"], "20"),
    ("10", "Bihar", ["Patna", "Muzaffarpur", "Gaya"], "80"),
    ("18", "Assam", ["Guwahati", "Dibrugarh"], "78"),
    ("19", "West Bengal", ["Kolkata", "Howrah", "Durgapur", "Siliguri"], "70"),
    ("20", "Jharkhand", ["Ranchi", "Jamshedpur", "Dhanbad"], "83"),
    ("21", "Odisha", ["Bhubaneswar", "Cuttack", "Rourkela"], "75"),
    ("22", "Chhattisgarh", ["Raipur", "Bhilai", "Bilaspur"], "49"),
    ("23", "Madhya Pradesh", ["Indore", "Bhopal", "Jabalpur", "Gwalior"], "45"),
    ("24", "Gujarat", ["Ahmedabad", "Surat", "Vadodara", "Rajkot"], "38"),
    ("27", "Maharashtra", ["Mumbai", "Pune", "Nagpur", "Nashik", "Thane", "Aurangabad"], "40"),
    ("29", "Karnataka", ["Bengaluru", "Mysuru", "Hubballi", "Mangaluru"], "56"),
    ("30", "Goa", ["Panaji", "Margao", "Vasco da Gama"], "403"),
    ("32", "Kerala", ["Kochi", "Thiruvananthapuram", "Kozhikode", "Thrissur"], "68"),
    ("33", "Tamil Nadu", ["Chennai", "Coimbatore", "Madurai", "Tiruppur", "Hosur"], "60"),
    ("34", "Puducherry", ["Puducherry"], "605"),
    ("36", "Telangana", ["Hyderabad", "Secunderabad", "Warangal"], "50"),
    ("37", "Andhra Pradesh", ["Visakhapatnam", "Vijayawada", "Guntur", "Tirupati"], "52"),
]

# Weighted towards the big commercial states, like real invoice traffic.
PLACE_WEIGHTS = {"27": 8, "29": 7, "33": 6, "07": 6, "24": 6, "09": 5, "36": 5, "06": 4, "19": 4}

NAME_FIRST = [
    "Shree", "Sri", "Ganesh", "Lakshmi", "Sai", "Om", "Balaji", "Vinayak", "Mahalaxmi", "Krishna",
    "Annapurna", "Bharat", "Jai", "Navkar", "Saraswati", "Swastik", "Unique", "Global", "Apex",
    "Sunrise", "Pioneer", "Eastern", "Deccan", "Kaveri", "Narmada", "Himalaya", "Vardhman",
    "Siddhi", "Akshar", "Trident", "Galaxy", "Royal", "Prime", "Sterling", "Metro", "Kiran",
]  # fmt: skip
NAME_SECOND = [
    "Traders", "Enterprises", "Industries", "Agencies", "Distributors", "Electricals", "Steels",
    "Textiles", "Pharma", "Infotech", "Solutions", "Marketing", "Hardware", "Automobiles",
    "Foods", "Logistics", "Systems", "Technologies", "Polymers", "Exports", "Corporation",
    "Associates", "Consultants", "Retail", "Furnishers", "Agro Products",
]  # fmt: skip
NAME_SUFFIX = ["Pvt. Ltd.", "Private Limited", "LLP", "& Co.", "", "Limited", "& Sons", ""]
# PAN 4th letter: C company, F firm/LLP, P individual (proprietor), H HUF.
SUFFIX_ENTITY = {
    "Pvt. Ltd.": "C", "Private Limited": "C", "Limited": "C", "LLP": "F", "& Co.": "F",
    "& Sons": "F", "": "P",
}  # fmt: skip

BANKS = [
    ("State Bank of India", "SBIN"),
    ("HDFC Bank", "HDFC"),
    ("ICICI Bank", "ICIC"),
    ("Axis Bank", "UTIB"),
    ("Kotak Mahindra Bank", "KKBK"),
    ("Bank of Baroda", "BARB"),
    ("Canara Bank", "CNRB"),
    ("Punjab National Bank", "PUNB"),
    ("IDFC FIRST Bank", "IDFB"),
    ("Federal Bank", "FDRL"),
]

TERMS = [
    "Goods once sold will not be taken back.",
    "Interest @ 18% p.a. will be charged if payment is not made within the due date.",
    "Our responsibility ceases as soon as the goods leave our premises.",
    "Subject to {city} jurisdiction only.",
    "E. & O.E.",
    "Payment to be made by A/c Payee cheque, NEFT or RTGS only.",
    "Certified that the particulars given above are true and correct.",
]
