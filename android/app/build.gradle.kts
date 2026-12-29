plugins { id("com.android.application") }

android {
    namespace = "io.github.idko34.lecture"
    compileSdk = 35
    defaultConfig {
        applicationId = "io.github.idko34.lecture"
        minSdk = 26
        targetSdk = 35
        versionCode = 10
        versionName = "1.9"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    // La clé de signature n'est pas dans le dépôt : LECTURE_KEYSTORE et LECTURE_KEYSTORE_PASSWORD la désignent.
    val keystore = System.getenv("LECTURE_KEYSTORE")
    if (keystore != null) signingConfigs.create("perso") {
        storeFile = file(keystore)
        storePassword = System.getenv("LECTURE_KEYSTORE_PASSWORD")
        keyAlias = "lecture"
        keyPassword = System.getenv("LECTURE_KEYSTORE_PASSWORD")
    }
    buildTypes.getByName("release") {
        isMinifyEnabled = false
        if (keystore != null) signingConfig = signingConfigs.getByName("perso")
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    androidTestImplementation("androidx.test.uiautomator:uiautomator:2.3.0")
}
