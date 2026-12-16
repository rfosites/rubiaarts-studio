#!/usr/bin/env bash
# Gera o APK nativo do Kemono Studio: copia o app para dentro do APK, compila, alinha e assina.
# Uso: bash android/build-apk.sh   (resultado: ~/Downloads/Kemono-Studio.apk)
# Precisa de: JDK 17 e Android SDK (padrão em ~/android-tools) e a chave em ~/android-tools/kemono-chave.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(dirname "$HERE")"
TOOLS="${KEMONO_TOOLS:-$HOME/android-tools}"
export JAVA_HOME="${JAVA_HOME:-$(ls -d "$TOOLS"/jdk/jdk-17* | head -1)}"
export ANDROID_HOME="${ANDROID_HOME:-$TOOLS/sdk}"
export PATH="$JAVA_HOME/bin:$PATH"
KEY="$TOOLS/kemono-chave"; BT="$ANDROID_HOME/build-tools/34.0.0"
PW="$(sed -n 's/^Senha (loja e chave): //p' "$KEY/LEIA-senha.txt")"

WWW="$HERE/app/src/main/assets/www"
rm -rf "$WWW"; mkdir -p "$WWW"
for f in "$ROOT"/*.html "$ROOT"/manifest.webmanifest; do cp "$f" "$WWW/"; done
for d in css js icons vendor; do cp -r "$ROOT/$d" "$WWW/"; done
echo "Arquivos do app copiados: $(find "$WWW" -type f | wc -l)"

printf 'sdk.dir=%s\n' "$(cygpath -m "$ANDROID_HOME" 2>/dev/null || echo "$ANDROID_HOME")" > "$HERE/local.properties"
(cd "$HERE" && ./gradlew.bat assembleRelease --no-daemon -q)

U="$HERE/app/build/outputs/apk/release/app-release-unsigned.apk"
"$BT/zipalign.exe" -f -p 4 "$U" "$HERE/app/build/aligned.apk"
"$BT/apksigner.bat" sign --ks "$KEY/kemono.keystore" --ks-key-alias kemono --ks-pass "pass:$PW" --key-pass "pass:$PW" --out "$HOME/Downloads/Kemono-Studio.apk" "$HERE/app/build/aligned.apk"
"$BT/apksigner.bat" verify "$HOME/Downloads/Kemono-Studio.apk"
ls -la "$HOME/Downloads/Kemono-Studio.apk"
