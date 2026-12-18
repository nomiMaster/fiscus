#!/bin/sh
# Usage: tests/rename.sh NewName   (run from the app folder)
set -e
OLD=$(grep -o "APP_NAME = '[^']*'" js/app.js | cut -d"'" -f2)
NEW="$1"
sed -i "s/APP_NAME = '$OLD'/APP_NAME = '$NEW'/" js/app.js
sed -i "s/<title>$OLD<\/title>/<title>$NEW<\/title>/; s/apple-mobile-web-app-title\" content=\"$OLD\"/apple-mobile-web-app-title\" content=\"$NEW\"/" index.html
sed -i "s/\"name\": \"[^\"]*\"/\"name\": \"$NEW – private money tracker\"/; s/\"short_name\": \"[^\"]*\"/\"short_name\": \"$NEW\"/" manifest.webmanifest
grep -n "$NEW" js/app.js index.html manifest.webmanifest | head
