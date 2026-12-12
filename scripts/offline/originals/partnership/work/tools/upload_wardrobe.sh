#!/bin/bash
# env: AVT_TOKEN, AVT_APIKEY. Uploads every manifest row to wardrobe-refs; prints dir<TAB>file<TAB>angle<TAB>path<TAB>sha256<TAB>bytes<TAB>http
W="/Volumes/T7/PARTNERSHIP:CEASE & DESIST AVT Edit/wardrobe"; U=3ca10935-8c3d-4479-9a0c-8bfe8050840c; A=8d4a4d22-41c0-43ab-ba99-92750f81e335
while IFS=$'\t' read -r d f angle; do
  src="$W/$d/$f"; p="$U/$A/partnership_cease_desist/$d/$f"
  sha=$(shasum -a 256 "$src" | cut -d' ' -f1); sz=$(stat -f %z "$src")
  code=$(curl -sS -o /dev/null -w "%{http_code}" -X POST -H "Authorization: Bearer $AVT_TOKEN" -H "apikey: $AVT_APIKEY" -H "Content-Type: image/jpeg" -H "x-upsert: true" --data-binary @"$src" "https://qoyxgnkvjukovkrvdaiq.supabase.co/storage/v1/object/wardrobe-refs/$p")
  printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$d" "$f" "$angle" "$p" "$sha" "$sz" "$code"
done < "$W/../work/tools/wardrobe_manifest.tsv"
