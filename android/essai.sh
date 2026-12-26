#!/bin/bash
# Lance le parcours du widget sur l'appareil branché et récupère les captures.
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb install -r app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb shell am instrument -w io.github.idko34.lecture.test/androidx.test.runner.AndroidJUnitRunner | tee resultat.txt
adb pull /sdcard/Android/data/io.github.idko34.lecture/files captures
adb logcat -d -t 400 '*:W' > captures/journal.txt
grep -q '^OK' resultat.txt
