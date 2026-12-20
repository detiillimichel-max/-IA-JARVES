package com.detillimichel.jarves;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(JarvesRuntimePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
