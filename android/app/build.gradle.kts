import javax.inject.Inject

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
}

// ---------------------------------------------------------------------------
// Shared web UI + brand assets.
// The internal pages (new tab, settings, history, bookmarks) are the same
// HTML/CSS/JS as on Windows: ../../shared/ui. Textures and the logo come from
// ../../assets (drawn by the Texture Agent). Nothing is copied into the repo:
// this task mirrors them into build/ with the repository layout
//   shared/ui/**, assets/brand/**, assets/textures/**
// and registers that directory as a generated asset source, so the WebView
// serves them at https://appassets.androidplatform.net/<same path>.
// ---------------------------------------------------------------------------
abstract class CollectWebAssets : DefaultTask() {
    @get:InputFiles
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val sharedUi: ConfigurableFileCollection

    @get:InputFiles
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val brandAssets: ConfigurableFileCollection

    @get:OutputDirectory
    abstract val outputDir: DirectoryProperty

    @get:Inject
    abstract val fs: FileSystemOperations

    @TaskAction
    fun collect() {
        fs.sync {
            into(outputDir)
            from(sharedUi) { into("shared/ui") }
            from(brandAssets) {
                // Only what the pages reference (keeps the APK small).
                include("brand/*.svg", "textures/**")
                exclude("**/*.md", "**/*.html")
                into("assets")
            }
        }
    }
}

val repoRoot = rootProject.layout.projectDirectory.dir("..")
val collectWebAssets = tasks.register<CollectWebAssets>("collectWebAssets") {
    sharedUi.from(repoRoot.dir("shared/ui"))
    brandAssets.from(repoRoot.dir("assets"))
    outputDir.set(layout.buildDirectory.dir("generated/ahb-web-assets"))
}

android {
    namespace = "com.ahbsolute.browser"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.ahbsolute.browser"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
        resourceConfigurations += listOf("ru", "en")
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            // Signed with the debug key so CI produces an installable APK;
            // replace with a real keystore for store releases.
            signingConfig = signingConfigs.getByName("debug")
        }
        debug {
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    buildFeatures {
        buildConfig = true
    }
    androidResources {
        // Keep compressed assets small but let WebView stream them quickly.
        noCompress += listOf("woff2")
    }
}

androidComponents {
    onVariants { variant ->
        variant.sources.assets?.addGeneratedSourceDirectory(collectWebAssets, CollectWebAssets::outputDir)
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.appcompat)
    implementation(libs.androidx.activity.ktx)
    implementation(libs.androidx.recyclerview)
    implementation(libs.androidx.webkit)
}
