#!/bin/bash
# Builds the widgets app (android/README.md). Needs: Node, a JDK, and aapt2, dalvik-exchange,
# zipalign and apksigner (apt install aapt dalvik-exchange zipalign apksigner), and:
#   ANDROID_JAR   Android's own classes and resources (an SDK's android.jar, or Robolectric's
#                 android-all jar from Maven Central)
#   KEYSTORE      the signing key, never kept in the repository; KEYSTORE_PASS its password.
#                 An update installs over the app only when signed with the same key.
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_JAR:?}" "${KEYSTORE:?}" "${KEYSTORE_PASS:?}"
node tools/generate.mjs
rm -rf build/work
mkdir -p build/work/classes build/work/r
W=build/work G=build/generated
aapt2 compile --dir res -o $W/res.zip
aapt2 compile --dir $G/res -o $W/generated.zip
aapt2 link -I "$ANDROID_JAR" --manifest AndroidManifest.xml --java $W/r -o $W/bare.apk \
  -0 arsc -0 webp --auto-add-overlay $W/res.zip $W/generated.zip
javac -nowarn -Xlint:-options --release 8 -encoding UTF-8 -classpath "$ANDROID_JAR" \
  -d $W/classes $(find src $G/src $W/r -name '*.java')
dalvik-exchange --dex --min-sdk-version=26 --output=$W/classes.dex $W/classes
(cd $W && zip -q -X bare.apk classes.dex)
zipalign -f -p 4 $W/bare.apk $W/aligned.apk
apksigner sign --ks "$KEYSTORE" --ks-pass env:KEYSTORE_PASS --out build/la-s78-widgets.apk $W/aligned.apk
apksigner verify --print-certs build/la-s78-widgets.apk | grep -i 'SHA-256'
ls -l build/la-s78-widgets.apk
