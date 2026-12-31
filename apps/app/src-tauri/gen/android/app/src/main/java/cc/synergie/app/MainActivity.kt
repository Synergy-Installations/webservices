package cc.synergie.app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.view.View
import android.webkit.CookieManager
import androidx.activity.SystemBarStyle
import androidx.activity.addCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    // Dark symbols: behind the bars is the white of the page.
    val light = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
    enableEdgeToEdge(light, light)
    // Comes after Tauri's own, which goes back one page: on the first page
    // the app only leaves the screen, so an upload is not cut off.
    onBackPressedDispatcher.addCallback(this) { moveTaskToBack(true) }
    leadHome(intent)
    super.onCreate(savedInstanceState)
    keepClearOfBars()
    getSystemService(NotificationManager::class.java).createNotificationChannel(
      NotificationChannel(
        getString(R.string.channel_id),
        getString(R.string.channel_name),
        NotificationManager.IMPORTANCE_HIGH
      )
    )
  }

  override fun onNewIntent(intent: Intent) {
    leadHome(intent)
    super.onNewIntent(intent)
  }

  /**
   * A link of a company (`firma.synergie.cc`) becomes the same page of the one
   * site the app shows. The rule is that of src/address.rs, which never gets to
   * see the link here: Tauri compares its name with the ones in
   * tauri.conf.json and does not know what `*.synergie.cc` means.
   */
  private fun leadHome(intent: Intent?) {
    val link = intent?.data ?: return
    if (link.scheme != "https" || link.port != -1) return
    val company = link.host?.lowercase()?.removeSuffix(".synergie.cc") ?: return
    val isCompany = company != link.host?.lowercase() && !company.contains('.')
    if (!isCompany || company in listOf("www", "clerk", "accounts")) return
    intent.data = link.buildUpon()
      .authority("www.synergie.cc")
      .appendQueryParameter("firma", company)
      .build()
  }

  /**
   * The system writes cookies only now and then. Whoever closes the app right
   * after signing in would otherwise be signed out the next time.
   */
  override fun onPause() {
    super.onPause()
    CookieManager.getInstance().flush()
  }

  /** The page ends where the bars, the camera and the keyboard begin. */
  private fun keepClearOfBars() {
    val content = findViewById<View>(android.R.id.content)
    content.setBackgroundColor(Color.WHITE)
    ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
      val taken = insets.getInsets(
        WindowInsetsCompat.Type.systemBars() or
          WindowInsetsCompat.Type.displayCutout() or
          WindowInsetsCompat.Type.ime()
      )
      view.setPadding(taken.left, taken.top, taken.right, taken.bottom)
      WindowInsetsCompat.CONSUMED
    }
  }
}
