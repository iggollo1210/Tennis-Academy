#!/bin/sh
# Muestra la huella SHA-256 de una clave (para assetlinks.json).
# Uso: ./huella.sh firma/depuracion.keystore android androiddebugkey
keytool -list -v -keystore "$1" -storepass "$2" -alias "$3" | grep "SHA256:"
