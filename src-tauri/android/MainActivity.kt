// Sustituye a la que genera `tauri android init`, porque src-tauri/gen/ se crea en cada compilación.
package dev.jasondevcode.astra

import android.content.res.Configuration
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    val content = findViewById<View>(android.R.id.content)
    paint(content)
    // Android dibuja la app bajo sus barras y muchos WebView no avisan a la página de la de navegación:
    // tapaba la última fila de teclas. Se reserva aquí el sitio de todas ellas, y la página no recibe ninguna.
    // Con el teclado pasa lo mismo: al abrirse, la página se encoge y lo que se escribe queda encima.
    // Los Android anteriores al 11 solo cuentan el teclado si se pide así.
    window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
    ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
      val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
      view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
      WindowInsetsCompat.CONSUMED
    }
  }

  // Antes de que cargue la página, para que ya lo encuentre.
  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    webView.addJavascriptInterface(Files(this), "AstraFiles")
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    paint(findViewById(android.R.id.content))
  }

  // Sigue al sistema, como los iconos de las barras: así siempre se leen, aunque en la app se elija otro tema.
  private fun paint(content: View) = content.setBackgroundColor(getColor(R.color.astra_surface))
}
