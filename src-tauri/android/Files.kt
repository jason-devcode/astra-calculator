// Guarda un archivo que crea la página donde elija el usuario. En la página es `window.AstraFiles` (src/sheets/save.ts).
package dev.jasondevcode.astra

import android.app.Activity
import android.content.Intent
import android.util.Base64
import android.webkit.JavascriptInterface
import java.io.File
import java.io.FileOutputStream

class Files(private val activity: MainActivity) {
  // Android llama a estas funciones desde otro hilo, siempre el mismo.
  private val waiting = File(activity.cacheDir, "export.tmp")

  @JavascriptInterface
  fun begin() = waiting.writeBytes(ByteArray(0))

  @JavascriptInterface
  fun append(base64: String) = FileOutputStream(waiting, true).use { it.write(Base64.decode(base64, Base64.DEFAULT)) }

  @JavascriptInterface
  fun save(name: String, type: String) = activity.runOnUiThread {
    val ask = Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type).putExtra(Intent.EXTRA_TITLE, name)
    activity.launchActivityForResult(ask) { result ->
      val place = result?.data?.data
      Thread {
        if (result?.resultCode == Activity.RESULT_OK && place != null) {
          activity.contentResolver.openOutputStream(place)?.use { out -> waiting.inputStream().use { it.copyTo(out) } }
        }
        waiting.delete()
      }.start()
    }
  }
}
