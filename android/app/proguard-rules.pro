# Methods the web page calls through the JavaScript bridge.
-keepclassmembers class com.religionapps.scriptureyear.NativeBridge {
    @android.webkit.JavascriptInterface <methods>;
}
