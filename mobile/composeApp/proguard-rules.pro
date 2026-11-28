# Ktor pulls optional JVM-only classes that don't exist on Android.
-dontwarn org.slf4j.**
-dontwarn java.lang.management.**
# kotlinx.serialization ships its own consumer rules; keep our @Serializable models' serializers.
-keepclassmembers @kotlinx.serialization.Serializable class com.paisaa.tracker.** {
    *** Companion;
    kotlinx.serialization.KSerializer serializer(...);
}
# Filament / gltfio call back into Java from native code: keep names intact.
