// GrandFit mobile app: a native shell around https://grandfit.unity.tj.
// Every section and role of the site works in the app and updates together with the site;
// the shell adds what a browser tab lacks: app icon, splash, full screen, hardware back,
// pull-to-refresh, an offline screen and opening phone/mail/messenger links in their apps.

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_inappwebview/flutter_inappwebview.dart';
import 'package:url_launcher/url_launcher.dart';

const String kSiteUrl = 'https://grandfit.unity.tj/';
const String kSiteHost = 'grandfit.unity.tj';
const Color kNight = Color(0xFF0B0D17);
const Color kBrand = Color(0xFF4F46E5);

/// Links that belong in their own apps rather than inside GrandFit.
const Set<String> kExternalHosts = {
  'wa.me',
  'api.whatsapp.com',
  't.me',
  'telegram.me',
  'instagram.com',
  'www.instagram.com',
  'facebook.com',
  'www.facebook.com',
  'youtube.com',
  'www.youtube.com',
  'maps.google.com',
  'play.google.com',
  'apps.apple.com',
  'github.com',
  'objects.githubusercontent.com',
};

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setSystemUIOverlayStyle(const SystemUiOverlayStyle(
    statusBarColor: Colors.white,
    statusBarIconBrightness: Brightness.dark,
    statusBarBrightness: Brightness.light,
    systemNavigationBarColor: Colors.white,
    systemNavigationBarIconBrightness: Brightness.dark,
  ));
  runApp(const GrandFitApp());
}

class GrandFitApp extends StatelessWidget {
  const GrandFitApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'GrandFit',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(useMaterial3: true, colorSchemeSeed: kBrand),
      home: const WebShell(),
    );
  }
}

class WebShell extends StatefulWidget {
  const WebShell({super.key});

  @override
  State<WebShell> createState() => _WebShellState();
}

class _WebShellState extends State<WebShell> {
  InAppWebViewController? _web;
  late final PullToRefreshController _pullToRefresh;
  double _progress = 0;
  bool _splash = true;
  bool _offline = false;

  @override
  void initState() {
    super.initState();
    _pullToRefresh = PullToRefreshController(
      settings: PullToRefreshSettings(color: kBrand),
      onRefresh: () async => _web?.reload(),
    );
  }

  bool _isOwnSite(Uri uri) => uri.host == kSiteHost || uri.host.endsWith('.$kSiteHost');

  Future<void> _openOutside(Uri uri) async {
    try {
      await launchUrl(uri, mode: LaunchMode.externalApplication);
    } catch (_) {
      // no app can open it: ignore
    }
  }

  Future<void> _retry() async {
    setState(() => _offline = false);
    final current = await _web?.getUrl();
    if (current == null || current.toString() == 'about:blank') {
      await _web?.loadUrl(urlRequest: URLRequest(url: WebUri(kSiteUrl)));
    } else {
      await _web?.reload();
    }
  }

  Future<void> _onBack() async {
    final web = _web;
    if (web != null && await web.canGoBack()) {
      await web.goBack();
    } else {
      await SystemNavigator.pop();
    }
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _onBack();
      },
      child: Scaffold(
        backgroundColor: Colors.white,
        body: SafeArea(
          child: Stack(
            children: [
              InAppWebView(
                initialUrlRequest: URLRequest(url: WebUri(kSiteUrl)),
                pullToRefreshController: _pullToRefresh,
                initialSettings: InAppWebViewSettings(
                  // the site hides its "install the app" buttons when it sees this
                  applicationNameForUserAgent: 'GrandFitApp/1.0',
                  javaScriptEnabled: true,
                  domStorageEnabled: true,
                  databaseEnabled: true,
                  useShouldOverrideUrlLoading: true,
                  supportMultipleWindows: true,
                  javaScriptCanOpenWindowsAutomatically: true,
                  mediaPlaybackRequiresUserGesture: false,
                  supportZoom: false,
                  allowsBackForwardNavigationGestures: true,
                  useHybridComposition: true,
                ),
                onWebViewCreated: (controller) => _web = controller,
                shouldOverrideUrlLoading: (controller, action) async {
                  final uri = action.request.url;
                  if (uri == null) return NavigationActionPolicy.ALLOW;
                  final scheme = uri.scheme.toLowerCase();
                  if (scheme == 'http' || scheme == 'https') {
                    if (_isOwnSite(uri) || !kExternalHosts.contains(uri.host.toLowerCase())) {
                      return NavigationActionPolicy.ALLOW; // GrandFit and payment pages stay in the app
                    }
                  } else if (scheme == 'about' || scheme == 'data' || scheme == 'blob' || scheme == 'javascript') {
                    return NavigationActionPolicy.ALLOW;
                  }
                  await _openOutside(uri); // tel:, mailto:, WhatsApp, Telegram, maps...
                  return NavigationActionPolicy.CANCEL;
                },
                onCreateWindow: (controller, action) async {
                  // target="_blank" links: open in the browser / their app
                  final uri = action.request.url;
                  if (uri != null) await _openOutside(uri);
                  return false;
                },
                onDownloadStartRequest: (controller, request) async {
                  await _openOutside(request.url);
                },
                onProgressChanged: (controller, progress) {
                  setState(() => _progress = progress / 100);
                  if (progress >= 100) _pullToRefresh.endRefreshing();
                },
                onLoadStop: (controller, url) async {
                  _pullToRefresh.endRefreshing();
                  if (_splash) setState(() => _splash = false);
                },
                onReceivedError: (controller, request, error) {
                  _pullToRefresh.endRefreshing();
                  if (request.isForMainFrame ?? true) {
                    setState(() {
                      _offline = true;
                      _splash = false;
                    });
                  }
                },
              ),
              if (_progress < 1 && !_splash)
                LinearProgressIndicator(
                  value: _progress,
                  minHeight: 2.5,
                  color: kBrand,
                  backgroundColor: Colors.transparent,
                ),
              if (_offline) OfflineView(onRetry: _retry),
              if (_splash) const SplashView(),
            ],
          ),
        ),
      ),
    );
  }
}

class SplashView extends StatelessWidget {
  const SplashView({super.key});

  @override
  Widget build(BuildContext context) {
    return Container(
      color: kNight,
      alignment: Alignment.center,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Image.asset('assets/icon-foreground.png', width: 132, height: 132),
          const SizedBox(height: 28),
          const SizedBox(
            width: 26,
            height: 26,
            child: CircularProgressIndicator(strokeWidth: 2.4, color: Color(0xFFE3B341)),
          ),
        ],
      ),
    );
  }
}

class OfflineView extends StatelessWidget {
  const OfflineView({super.key, required this.onRetry});

  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    return Container(
      color: Colors.white,
      padding: const EdgeInsets.symmetric(horizontal: 32),
      alignment: Alignment.center,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 72,
            height: 72,
            decoration: BoxDecoration(color: const Color(0xFFEEF2FF), borderRadius: BorderRadius.circular(22)),
            child: const Icon(Icons.wifi_off_rounded, size: 34, color: kBrand),
          ),
          const SizedBox(height: 22),
          const Text(
            'Нет подключения к интернету',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 19, fontWeight: FontWeight.w700, color: Color(0xFF0F172A)),
          ),
          const SizedBox(height: 8),
          const Text(
            'Проверьте Wi-Fi или мобильные данные и попробуйте ещё раз.',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 14.5, height: 1.4, color: Color(0xFF64748B)),
          ),
          const SizedBox(height: 26),
          FilledButton.icon(
            onPressed: onRetry,
            style: FilledButton.styleFrom(
              backgroundColor: kBrand,
              padding: const EdgeInsets.symmetric(horizontal: 26, vertical: 14),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
            ),
            icon: const Icon(Icons.refresh_rounded),
            label: const Text('Повторить', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
          ),
        ],
      ),
    );
  }
}
