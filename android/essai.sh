#!/bin/bash
# Lance le parcours du widget sur l'appareil branché et récupère les captures.
# L'accueil du téléphone simulé rame juste après le démarrage : on lui laisse le temps, et on cache ses alertes.
adb shell settings put global hide_error_dialogs 1
adb shell input keyevent HOME
sleep 45
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb install -r app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
# Les services Google se relancent après une mise à jour, et Android ferme alors les applis qui s'en servent (WebView) :
# on attend qu'ils tiennent une minute sans changer de processus, quatre minutes au plus.
avant=; depuis=$SECONDS; limite=$((SECONDS + 240))
while [ $((SECONDS - depuis)) -lt 60 ] && [ $SECONDS -lt $limite ]; do
  gms=$(adb shell pidof com.google.android.gms.persistent com.google.android.gms | tr -d '\r')
  if [ -z "$gms" ] || [ "$gms" != "$avant" ]; then echo "services Google : ${gms:-arrêtés}"; avant=$gms; depuis=$SECONDS; fi
  sleep 3
done
adb shell am instrument -w io.github.idko34.lecture.test/androidx.test.runner.AndroidJUnitRunner | tee resultat.txt
mkdir -p captures
adb logcat -d -b crash | tee captures/plantage.txt
# Pourquoi un processus a été arrêté, par exemple « depends on provider … in dying proc ».
adb logcat -d -b events,system -s am_kill am_proc_died am_crash ActivityManager:I | grep -E 'am_kill|am_proc_died|am_crash|Killing|died' | tee captures/arrets.txt | grep -E 'lecture|gms' | tail -20
# Un par un : `adb pull` sur le dossier s'arrête au premier fichier illisible, comme le journal de la fausse Kobo.
for f in $(adb shell 'ls /sdcard/Android/data/io.github.idko34.lecture/files/' | tr -d '\r' | grep -E '\.(png|jpg|txt)$'); do
  adb pull "/sdcard/Android/data/io.github.idko34.lecture/files/$f" captures/
done
cat captures/bnf.txt # ce que les sites de la BnF ont répondu
adb logcat -d -t 3000 '*:W' > captures/journal.txt
grep -q '^OK' resultat.txt || exit 1

# Rappel de lecture : l'essai l'a laissé activé, tous les jours à 21:00. Il doit survivre à un vrai redémarrage, sans rouvrir l'appli.
alarme() { adb shell dumpsys alarm | grep -A3 'RTC_WAKEUP.*io.github.idko34.lecture' | tee -a captures/rappel.txt | grep -q lecture; }
adb shell am start -W -n io.github.idko34.lecture/.MainActivity
sleep 10
alarme || { echo "Rappel : pas d'alarme après l'ouverture"; exit 1; }
adb shell input keyevent HOME
adb reboot
adb wait-for-device
until [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1 ]; do sleep 2; done
for i in $(seq 40); do alarme && break; sleep 3; done
alarme || { echo "Rappel : pas d'alarme après le redémarrage"; exit 1; }
# On avance l'horloge à 20:59:40 et on attend la notification.
adb shell settings put global auto_time 0
adb root; sleep 3; adb wait-for-device
read -r s h m sec <<< "$(adb shell date '+%s\ %H\ %M\ %S' | tr -d '\r')"
adb shell cmd alarm set-time $(( (s + (75580 - (10#$h * 3600 + 10#$m * 60 + 10#$sec) + 86400) % 86400) * 1000 ))
adb shell date
for i in $(seq 30); do adb shell dumpsys notification --noredact | grep -A40 'NotificationRecord.*lecture' > captures/rappel-notification.txt; [ -s captures/rappel-notification.txt ] && break; sleep 3; done
adb shell date
adb shell input keyevent WAKEUP; adb shell wm dismiss-keyguard; adb shell cmd statusbar expand-notifications; sleep 4
adb exec-out screencap -p > captures/13-rappel-apres-redemarrage.png
grep 'Il te reste' captures/rappel-notification.txt || { echo "Rappel : pas de notification à l'heure dite"; exit 1; }
alarme || { echo "Rappel : le suivant n'est pas programmé"; exit 1; }
