"""Patch the generated AndroidManifest.xml for v2: own applicationId,
Arabic launcher name, mic permission, loopback cleartext for the local page."""
import re

p = "android/app/src/main/AndroidManifest.xml"
s = open(p, encoding="utf-8").read()

perms = (
    '    <uses-permission android:name="android.permission.RECORD_AUDIO"/>\n'
    '    <uses-permission android:name="android.permission.INTERNET"/>\n'
    '    <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS"/>\n'
    '    <uses-permission android:name="android.permission.WAKE_LOCK"/>\n'
    '    <uses-permission android:name="android.permission.BLUETOOTH"/>\n'
    '    <uses-permission android:name="android.permission.BLUETOOTH_CONNECT"/>\n'
)
if "RECORD_AUDIO" not in s:
    s = s.replace("<application", perms + "    <application", 1)

if "usesCleartextTraffic" not in s:
    s = s.replace("<application", '<application android:usesCleartextTraffic="true"', 1)

q = ('<intent>\n            <action android:name="android.speech.RecognitionService"/>\n'
     '        </intent>\n        ')
if "android.speech.RecognitionService" not in s:
    if "<queries>" in s:
        s = s.replace("<queries>", "<queries>\n        " + q, 1)
    else:
        s = s.replace("</manifest>", "    <queries>\n        " + q + "</queries>\n</manifest>")

s = re.sub(r'android:label="[^"]*"', 'android:label="تسميع - نسخة ٢"', s, count=1)
open(p, "w", encoding="utf-8").write(s)
print(s)
