package com.wangzhiwei05.moontv;

import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;
import androidx.annotation.NonNull;
import androidx.core.view.WindowCompat;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // 全面屏适配
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        
        // 保持屏幕常亮（针对播放场景优化）
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        // --- 核心修复代码开始 ---
        WebView webView = getBridge().getWebView();
        if (webView != null) {
            // 问题二：修改 UserAgent，去除 Mobile 标识，显示桌面版网页（找回顶部功能键）
            WebSettings settings = webView.getSettings();
            String ua = settings.getUserAgentString();
            // 移除 "Mobile" 关键字，强制识别为 PC/平板
            settings.setUserAgentString(ua.replace("Mobile", "").trim());

            // 去网页化：禁止缩放（双指缩放、缩放按钮都不出现）
            settings.setSupportZoom(false);
            settings.setBuiltInZoomControls(false);
            settings.setDisplayZoomControls(false);

            // 去网页化：所有 http(s) 链接都在 App 内打开，不跳外部浏览器；
            // 继承 BridgeWebViewClient，Capacitor 的本地服务、JS 桥、离线页
            // （server.errorPath）等行为全部保留。
            webView.setWebViewClient(new MoonTvWebViewClient(getBridge()));

            // 问题一：全屏播放体验修复（沉浸式 + 强制横屏）
            webView.setWebChromeClient(new WebChromeClient() {
                private View mCustomView;
                private WebChromeClient.CustomViewCallback mCustomViewCallback;

                @Override
                public void onShowCustomView(View view, CustomViewCallback callback) {
                    if (mCustomView != null) {
                        callback.onCustomViewHidden();
                        return;
                    }
                    mCustomView = view;
                    mCustomViewCallback = callback;

                    // 1. 隐藏状态栏和导航栏 (沉浸式)
                    getWindow().getDecorView().setSystemUiVisibility(
                            View.SYSTEM_UI_FLAG_FULLSCREEN
                                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                                    | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    );

                    // 2. 强制横屏
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE);

                    // 3. 添加全屏视图
                    ((ViewGroup) getWindow().getDecorView()).addView(mCustomView, new FrameLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT));
                }

                @Override
                public void onHideCustomView() {
                    if (mCustomView == null) return;
                    
                    ((ViewGroup) getWindow().getDecorView()).removeView(mCustomView);
                    mCustomView = null;

                    // 恢复系统 UI 显示
                    getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);

                    // 强制切回竖屏
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);

                    if (mCustomViewCallback != null) {
                        mCustomViewCallback.onCustomViewHidden();
                        mCustomViewCallback = null;
                    }
                }
            });
        }
        // --- 核心修复代码结束 ---
    }

    /**
     * 只改一件事：http(s) 链接一律在当前 WebView 内打开，不跳外部浏览器。
     * 其余全部交给 Capacitor 默认实现（本地服务、JS 桥、主页面加载失败时
     * 跳转 server.errorPath 指定的本地离线页，都在父类里）。
     */
    private static class MoonTvWebViewClient extends BridgeWebViewClient {
        MoonTvWebViewClient(Bridge bridge) {
            super(bridge);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            String scheme = url.getScheme();
            if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) {
                view.loadUrl(url.toString());
                return true;
            }
            return super.shouldOverrideUrlLoading(view, request);
        }
    }

    @Override
    public void onConfigurationChanged(@NonNull Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        // 监听屏幕旋转，可在此处添加特定的布局调整逻辑
        if (newConfig.orientation == Configuration.ORIENTATION_LANDSCAPE) {
            // 横屏时的处理
        } else if (newConfig.orientation == Configuration.ORIENTATION_PORTRAIT) {
            // 竖屏时的处理
        }
    }
}