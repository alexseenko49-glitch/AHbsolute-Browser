# AHbsolute Browser — R8 rules.
# Keep WebView JS-facing classes (none use @JavascriptInterface; the bridge is a
# WebMessageListener), so default AndroidX consumer rules are sufficient.
-keepattributes *Annotation*
