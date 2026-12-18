package com.vistraro.doctor

import android.annotation.SuppressLint
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceError
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Button
import androidx.compose.material3.Text
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.WindowCompat

private const val APP_HOME = "https://pleasant-forestgreen-toad-77.hostingersite.com/business?app=1"

class MainActivity : ComponentActivity() {
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private val filePicker = registerForActivityResult(androidx.activity.result.contract.ActivityResultContracts.GetContent()) { uri ->
        fileCallback?.onReceiveValue(if (uri == null) null else arrayOf(uri))
        fileCallback = null
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, true)
        window.statusBarColor = android.graphics.Color.rgb(245, 248, 252)
        window.navigationBarColor = android.graphics.Color.rgb(245, 248, 252)
        setContent {
            MaterialTheme {
                Surface(Modifier.fillMaxSize(), color = Color(0xFFF5F8FC)) {
                    UniversalProfessionalApp()
                }
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Composable
    private fun UniversalProfessionalApp() {
        var webView by remember { mutableStateOf<WebView?>(null) }
        var loading by remember { mutableStateOf(true) }
        var loadError by remember { mutableStateOf(false) }
        BackHandler(enabled = webView?.canGoBack() == true) {
            webView?.goBack()
        }
        Box(Modifier.fillMaxSize()) {
            AndroidView(
                modifier = Modifier.fillMaxSize(),
                factory = { context ->
                    WebView(context).apply {
                        webView = this
                        settings.javaScriptEnabled = true
                        settings.domStorageEnabled = true
                        settings.databaseEnabled = true
                        settings.loadsImagesAutomatically = true
                        settings.javaScriptCanOpenWindowsAutomatically = false
                        settings.allowFileAccess = false
                        settings.allowContentAccess = true
                        settings.setSupportMultipleWindows(false)
                        settings.safeBrowsingEnabled = true
                        settings.builtInZoomControls = false
                        settings.displayZoomControls = false
                        settings.userAgentString = settings.userAgentString + " VistraroDoctor/1.0.1"
                        CookieManagerCompat.enableThirdPartyCookies(this)
                        webViewClient = object : WebViewClient() {
                            override fun onPageStarted(view: WebView?, url: String?, favicon: android.graphics.Bitmap?) {
                                loading = true
                                loadError = false
                            }
                            override fun onPageFinished(view: WebView?, url: String?) {
                                loading = false
                                loadError = false
                            }
                            override fun onReceivedError(view: WebView?, request: WebResourceRequest?, error: WebResourceError?) {
                                if (request?.isForMainFrame == true) { loading = false; loadError = true }
                            }
                            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                                val url = request?.url ?: return false
                                if (url.scheme == "https" && url.host == "pleasant-forestgreen-toad-77.hostingersite.com") return false
                                return try {
                                    context.startActivity(Intent(Intent.ACTION_VIEW, url))
                                    true
                                } catch (_: Throwable) { false }
                            }
                        }
                        webChromeClient = object : WebChromeClient() {
                            override fun onShowFileChooser(
                                view: WebView?,
                                callback: ValueCallback<Array<Uri>>?,
                                params: FileChooserParams?
                            ): Boolean {
                                fileCallback?.onReceiveValue(null)
                                fileCallback = callback
                                filePicker.launch("*/*")
                                return true
                            }
                        }
                        loadUrl(APP_HOME)
                    }
                },
                update = { view -> webView = view }
            )
            if (loading) {
                CircularProgressIndicator(Modifier.align(Alignment.Center), color = Color(0xFF087F8C))
            }
            if (loadError) {
                androidx.compose.foundation.layout.Column(
                    Modifier.align(Alignment.Center).fillMaxSize(),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = androidx.compose.foundation.layout.Arrangement.Center
                ) {
                    Text("Unable to connect to Vistraro", color = Color(0xFF102B4D), style = MaterialTheme.typography.titleMedium)
                    Text("Check your internet connection and try again.", color = Color(0xFF61788A))
                    Button(onClick = { loadError = false; loading = true; webView?.reload() }) { Text("Retry") }
                }
            }
        }
    }

    override fun onDestroy() {
        fileCallback?.onReceiveValue(null)
        fileCallback = null
        super.onDestroy()
    }
}

private object CookieManagerCompat {
    fun enableThirdPartyCookies(view: WebView) {
        android.webkit.CookieManager.getInstance().setAcceptCookie(true)
        android.webkit.CookieManager.getInstance().setAcceptThirdPartyCookies(view, true)
    }
}
