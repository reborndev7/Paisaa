import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    kotlin("multiplatform")
    kotlin("plugin.compose")
    kotlin("plugin.serialization")
    id("org.jetbrains.compose")
    id("com.android.application")
}

val ktor = "3.1.3"

kotlin {
    // iOS later: add iosArm64()/iosSimulatorArm64() + an iosMain with the Platform actuals.
    androidTarget { compilerOptions { jvmTarget.set(JvmTarget.JVM_17) } }

    compilerOptions { freeCompilerArgs.add("-Xexpect-actual-classes") }

    sourceSets {
        commonTest.dependencies { implementation(kotlin("test")) }
        commonMain.dependencies {
            implementation(compose.runtime)
            implementation(compose.foundation)
            implementation(compose.material3)
            implementation(compose.materialIconsExtended)
            implementation(compose.ui)
            implementation(compose.components.resources)
            implementation("io.ktor:ktor-client-core:$ktor")
            implementation("io.ktor:ktor-client-content-negotiation:$ktor")
            implementation("io.ktor:ktor-serialization-kotlinx-json:$ktor")
            implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.8.1")
            implementation("org.jetbrains.kotlinx:kotlinx-datetime:0.6.2")
            implementation("io.coil-kt.coil3:coil-compose:3.1.0")
            implementation("io.coil-kt.coil3:coil-network-ktor3:3.1.0")
            implementation("dev.chrisbanes.haze:haze:1.6.10")          // backdrop blur for the glass surfaces
        }
        androidMain.dependencies {
            implementation("androidx.activity:activity-compose:1.10.1")
            implementation("androidx.browser:browser:1.8.0")
            implementation("io.ktor:ktor-client-okhttp:$ktor")
            // Login-screen 3D Arcan (glTF with skinning + animation clips)
        }
    }
}

android {
    namespace = "com.paisaa.tracker"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.paisaa.tracker" // same id + key as the old wrapper, so it installs over it
        minSdk = 24
        targetSdk = 35
        versionCode = (System.getenv("VERSION_CODE") ?: "100").toInt()
        versionName = "2.0.${System.getenv("VERSION_CODE") ?: "0"}"
        ndk { abiFilters += "arm64-v8a" }   // all current phones + Apple-silicon emulators; keeps Filament's native libs to one ABI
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
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.getByName("release")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

compose.resources {
    packageOfResClass = "com.paisaa.tracker.res"
}
