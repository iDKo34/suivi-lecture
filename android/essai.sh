#!/bin/bash
# Lance le parcours du widget sur l'appareil branché et récupère les captures.
# L'accueil du téléphone simulé rame juste après le démarrage : on lui laisse le temps, et on cache ses alertes.
adb shell settings put global hide_error_dialogs 1
adb shell input keyevent HOME
sleep 45
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb install -r app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb shell am instrument -w io.github.idko34.lecture.test/androidx.test.runner.AndroidJUnitRunner | tee resultat.txt
mkdir -p captures
adb logcat -d -b crash | tee captures/plantage.txt
adb pull /sdcard/Android/data/io.github.idko34.lecture/files/. captures
adb logcat -d -t 3000 '*:W' > captures/journal.txt
grep -q '^OK' resultat.txt
