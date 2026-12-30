plugins {
    id("com.android.application")
}

android {
    namespace = "io.github.hobbiespark.barcount.mictest"
    compileSdk = 36

    defaultConfig {
        applicationId = "io.github.hobbiespark.barcount.mictest"
        // 29: the lowest version that can save recordings to Music/barCount through MediaStore without a permission.
        // 29: 녹음 파일을 MediaStore의 Music/barCount 폴더에 권한 없이 저장하기 위한 최소 버전
        minSdk = 29
        targetSdk = 36
        versionCode = 1
        versionName = "0.1"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
