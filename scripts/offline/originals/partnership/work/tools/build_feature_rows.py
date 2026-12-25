import csv, json, uuid, sys
log = sys.argv[1]
A = "8d4a4d22-41c0-43ab-ba99-92750f81e335"
P = {
 "01_polo_bears_sweater_cream": dict(feature_type="wardrobe_top", label="Polo Ralph Lauren Polo Bears Sweater — Authentic Cream (Partnership)",
   source_url="https://www.ralphlauren.com/men-clothing-sweaters/polo-bears-sweater/100103910.html",
   dims="Cream crew-neck wool sweater with a ribbed collar, cuffs and hem. Large embroidered Polo Bear family centred on the chest: a bear in a red guardsman jacket on the left, a bear in a black tuxedo with sunglasses on the right, a small bear in a red jacket in front. Small red 'RL' embroidered at the lower right front. Worn over the Nature Brown oxford buttoned to the top, its button-down collar sitting over the crew neck.",
   tags=["sweater","ralph lauren","polo bear","cream","partnership"]),
 "02_prada_renylon_cap_black": dict(feature_type="wardrobe_accessory", label="Prada Re-Nylon baseball cap — Black (Partnership)",
   source_url="https://www.prada.com/us/en/p/re-nylon-baseball-cap/2HC274_2DMI_F0002",
   dims="Black Re-Nylon six-panel baseball cap with a button on top, a curved brim with rows of stitching, a silver-and-black enamelled triangle logo plate on the left side panel, an adjustable strap at the back.",
   tags=["cap","prada","re-nylon","black","partnership"]),
 "03_prada_wool_cashmere_beanie_black": dict(feature_type="wardrobe_accessory", label="Prada wool and cashmere beanie — Black (Partnership)",
   source_url="https://www.prada.com/us/en/p/wool-and-cashmere-beanie/2HC426_3IM_F0002",
   dims="Black ribbed wool-and-cashmere beanie with a deep folded cuff; a silver-and-black enamelled triangle logo plate centred on the cuff.",
   tags=["beanie","prada","black","knit","partnership"]),
 "04_prada_renylon_puffer_black": dict(feature_type="wardrobe_outerwear", label="Prada Re-Nylon puffer jacket — Black, hooded (Partnership)",
   source_url="https://www.prada.com/us/en/p/re-nylon-puffer-jacket/SGN955_1WQ9_F0002_S_OOO",
   dims="Black Re-Nylon padded jacket, hip length, attached hood, centre zip up to the chin, a horizontal welt pocket on the left chest with the triangle logo plate just below it, vertical zip hand pockets, elastic cuffs, drawcord hem with silver toggles.",
   tags=["puffer","prada","re-nylon","black","hooded","partnership"]),
 "05_prada_suede_shearling_bomber_cord": dict(feature_type="wardrobe_outerwear", label="Prada suede and shearling bomber jacket — Cord (Partnership)",
   source_url="https://www.prada.com/us/en/p/suede-and-shearling-bomber-jacket/UPW590_172L_F0065_S_OOO",
   dims="Tan suede bomber with a large honey-blond shearling collar, shoulder epaulettes with silver snaps, a covered centre placket with snaps, two flap patch pockets with silver snaps on the lower front, rib-knit cuffs and waistband in tan, a stitched triangle centred under the collar at the back.",
   tags=["bomber","prada","suede","shearling","tan","partnership"]),
 "06_prada_cotton_blend_coat_clay_grey": dict(feature_type="wardrobe_outerwear", label="Prada cotton blend coat — Clay Grey, with the yellow capelet (Partnership, LAST SHOT)",
   source_url="https://www.prada.com/us/en/p/cotton-blend-coat/SGD214_199T_F0572_S_OOO",
   dims="Long tan double-breasted cotton-blend trench coat, collarless, belted at the waist with a self belt and buckle, epaulettes. Worn WITH the mustard-yellow cargo capelet over the shoulders, exactly as on the runway model: the capelet covers the shoulders and upper chest, two snap-flap patch pockets on its front, a high funnel collar zipped up to the chin, snaps along its lower edge. Main picture = front worn with the capelet; the flat and no-capelet pictures show the coat itself.",
   tags=["coat","trench","prada","tan","yellow capelet","last shot","partnership"]),
 "07_rl_garment_dyed_oxford_nature_brown": dict(feature_type="wardrobe_top", label="Polo Ralph Lauren Garment-Dyed Oxford Shirt — Nature Brown (Partnership)",
   source_url="https://www.ralphlauren.com/men-clothing-button-down-shirts/garment-dyed-oxford-shirt/460022.html",
   dims="Mid-brown garment-dyed oxford-cloth shirt, button-down collar, white buttons, small embroidered pony on the left chest, long sleeves. Worn fully buttoned to the top, under the Polo Bears sweater.",
   tags=["shirt","oxford","ralph lauren","brown","button-down","partnership"]),
 "08_rl_martini_bear_beanie_regal_carmine": dict(feature_type="wardrobe_accessory", label="Polo Ralph Lauren Martini Bear Wool-Cashmere Beanie — Regal Carmine (Partnership)",
   source_url="https://www.ralphlauren.com/men-accessories-hats-scarves-gloves/martini-bear-wool-cashmere-beanie/100105056.html",
   dims="Red brushed wool-cashmere rib-knit beanie with a folded cuff; the Martini Bear (a bear in a dark tuxedo holding a martini glass) embroidered centred on the front of the cuff.",
   tags=["beanie","ralph lauren","martini bear","red","partnership"]),
}
rows = {}
for d, f, angle, path, sha, sz, code in csv.reader(open(log), delimiter="\t"):
    assert code == "200", (d, f, code)
    r = rows.setdefault(d, {"refs": []})
    r["refs"].append({"id": str(uuid.uuid4()), "url": path, "storage_path": path, "angle": angle, "label": f.rsplit('.',1)[0], "sha256": sha, "size_bytes": int(sz)})
out = []
for d, r in rows.items():
    p = P[d]; first = r["refs"][0]
    out.append({"artist_id": A, "feature_type": p["feature_type"], "label": p["label"], "file_url": first["url"], "storage_path": first["url"],
      "is_primary": False, "is_locked": True, "reinforce_on_drift": True, "source_url": p["source_url"], "dimensions_description": p["dims"],
      "tags": p["tags"], "reference_images": r["refs"],
      "metadata_json": {"mime_type": "image/jpeg", "bucket": "wardrobe-refs", "sha256": first["sha256"], "size_bytes": first["size_bytes"],
        "project_id": "0c5c4421-1298-4919-bf62-2764ce7837fa", "project": "Partnership / Cease & Desist", "piece_key": d,
        "t7_folder": "/Volumes/T7/PARTNERSHIP:CEASE & DESIST AVT Edit/wardrobe/" + d,
        "chosen_by": "Fendi, 16 Nov 2026", "imported_at": "2026-11-16"}})
print(json.dumps(out))
