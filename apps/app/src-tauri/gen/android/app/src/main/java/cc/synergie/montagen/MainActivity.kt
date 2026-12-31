package cc.synergie.montagen

import android.app.NotificationChannel
import android.app.NotificationManager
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
