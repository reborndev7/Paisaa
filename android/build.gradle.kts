// Trusted Web Activity: the app opens https://paisaa-tracker.vercel.app full-screen in Chrome.
// Same site, same backend, same database as desktop — nothing to sync.
plugins { id("com.android.application") version "8.7.3" }

android {
    namespace = "com.paisaa.tracker"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.paisaa.tracker"
        minSdk = 23
        targetSdk = 35
        // CI passes the run number so every build installs over the previous one.
        versionCode = (System.getenv("VERSION_CODE") ?: "1").toInt()
        versionName = "1.0.${System.getenv("VERSION_CODE") ?: "0"}"
    }

    signingConfigs {
        create("release") {
            storeFile = System.getenv("KEYSTORE_PATH")?.let { file(it) }
            storePassword = System.getenv("KEYSTORE_PASSWORD")
            storeType = "pkcs12"
            keyAlias = "paisaa"
            keyPassword = System.getenv("KEYSTORE_PASSWORD")
        }
    }
    buildTypes {
        release { signingConfig = signingConfigs.getByName("release") }
    }
}

dependencies {
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.5.0")
}
