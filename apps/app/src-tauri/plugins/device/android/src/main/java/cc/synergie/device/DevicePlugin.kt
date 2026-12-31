package cc.synergie.device

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Intent
import android.net.Uri
import android.webkit.URLUtil
import android.webkit.WebView
import androidx.activity.result.ActivityResult
import androidx.browser.customtabs.CustomTabsClient
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.content.FileProvider
import app.tauri.annotation.ActivityCallback
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.File
import java.io.IOException
import kotlin.concurrent.thread
import org.json.JSONObject

@InvokeArg
class FileArgs {
    lateinit var path: String
    lateinit var mime: String
}

@InvokeArg
class PageArgs {
    lateinit var url: String
}

@TauriPlugin
class DevicePlugin(private val activity: Activity) : Plugin(activity) {

    /**
     * Ordinary download links: Android's web view only reports them. The page
     * loads the file itself, because it has the session and can read `blob:`.
     */
    override fun load(webView: WebView) {
        super.load(webView)
        webView.setDownloadListener { url, _, disposition, mime, _ ->
            val name = URLUtil.guessFileName(url, disposition, mime)
            webView.evaluateJavascript(
                "($SAVE_FROM_PAGE)(${JSONObject.quote(url)},${JSONObject.quote(name)})", null
            )
        }
    }

    /**
     * A tab of the browser over the app, for signing in. It closes by itself
     * when its link leads back. Without a browser that can do this, the
     * normal one opens.
     */
    @Command
    fun openTab(invoke: Invoke) {
        val page = Uri.parse(invoke.parseArgs(PageArgs::class.java).url)
        val browser = CustomTabsClient.getPackageName(activity, null)
        try {
            if (browser == null) {
                activity.startActivity(Intent(Intent.ACTION_VIEW, page))
            } else {
                val tab = CustomTabsIntent.Builder().setShowTitle(true).build()
                tab.intent.setPackage(browser)
                tab.launchUrl(activity, page)
            }
            invoke.resolve()
        } catch (error: ActivityNotFoundException) {
            invoke.reject("There is no browser")
        }
    }

    /** Shows the file in the app that this phone has for it. */
    @Command
    fun openFile(invoke: Invoke) {
        val args = invoke.parseArgs(FileArgs::class.java)
        val show = Intent(Intent.ACTION_VIEW)
            .setDataAndType(uriOf(args.path), args.mime)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        try {
            activity.startActivity(show)
            invoke.resolve(status("done"))
        } catch (error: ActivityNotFoundException) {
            saveFile(invoke)
        }
    }

    /** The system's "save as" dialog. */
    @Command
    fun saveFile(invoke: Invoke) {
        val args = invoke.parseArgs(FileArgs::class.java)
        val intent = Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(args.mime)
            .putExtra(Intent.EXTRA_TITLE, File(args.path).name)
        startActivityForResult(invoke, intent, "onPlaceChosen")
    }

    @ActivityCallback
    fun onPlaceChosen(invoke: Invoke, result: ActivityResult) {
        val place = result.data?.data
        if (result.resultCode != Activity.RESULT_OK || place == null) {
            invoke.resolve(status("cancelled"))
            return
        }
        val args = invoke.parseArgs(FileArgs::class.java)
        // The place may be a cloud folder, so not on the main thread.
        thread {
            try {
                val target = activity.contentResolver.openOutputStream(place)
                    ?: throw IOException("The place cannot be written to")
                target.use { output ->
                    File(args.path).inputStream().use { it.copyTo(output) }
                }
                invoke.resolve(status("done"))
            } catch (error: Exception) {
                invoke.reject(error.message ?: "The file could not be written")
            }
        }
    }

    /** The share sheet. Android does not tell what the person does there. */
    @Command
    fun shareFile(invoke: Invoke) {
        val args = invoke.parseArgs(FileArgs::class.java)
        val uri = uriOf(args.path)
        val send = Intent(Intent.ACTION_SEND)
            .setType(args.mime)
            .putExtra(Intent.EXTRA_STREAM, uri)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        send.clipData = ClipData.newRawUri(null, uri)
        activity.startActivity(Intent.createChooser(send, null))
        invoke.resolve(status("done"))
    }

    /**
     * Without google-services.json there is no Firebase app, and asking it for
     * a token would throw.
     */
    @SuppressLint("DiscouragedApi")
    @Command
    fun canReceivePush(invoke: Invoke) {
        val id = activity.resources.getIdentifier("google_app_id", "string", activity.packageName)
        invoke.resolve(JSObject().put("value", id != 0))
    }

    /** An address that other apps may read the file from. */
    private fun uriOf(path: String): Uri =
        FileProvider.getUriForFile(activity, "${activity.packageName}.fileprovider", File(path))

    private fun status(value: String) = JSObject().put("status", value)

    private companion object {
        const val SAVE_FROM_PAGE = """async (url, name) => {
            const answer = await fetch(url);
            if (!answer.ok) return;
            const blob = await answer.blob();
            const reader = new FileReader();
            reader.onload = () => window.__TAURI_INTERNALS__.invoke("file_save", {
                file: { name, mime: blob.type, content: reader.result.split(",")[1] ?? "" }
            });
            reader.readAsDataURL(blob);
        }"""
    }
}
