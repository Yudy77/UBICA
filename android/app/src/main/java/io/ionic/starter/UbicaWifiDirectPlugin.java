package io.ionic.starter;

import android.Manifest;
import android.content.Context;
import android.net.wifi.p2p.WifiP2pDevice;
import android.net.wifi.p2p.WifiP2pManager;
import android.os.Build;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(name = "UbicaWifiDirect", permissions = {
    @Permission(alias = "cercanos", strings = {Manifest.permission.NEARBY_WIFI_DEVICES}),
    @Permission(alias = "ubicacion", strings = {Manifest.permission.ACCESS_FINE_LOCATION})
})
public class UbicaWifiDirectPlugin extends Plugin {
    private WifiP2pManager manager;
    private WifiP2pManager.Channel channel;

    @Override
    public void load() {
        manager = (WifiP2pManager) getContext().getSystemService(Context.WIFI_P2P_SERVICE);
        if (manager != null) {
            channel = manager.initialize(getContext(), getContext().getMainLooper(), null);
        }
    }

    private String permiso() {
        return Build.VERSION.SDK_INT >= 33 ? "cercanos" : "ubicacion";
    }

    @PluginMethod
    public void iniciarBusqueda(PluginCall call) {
        if (manager == null || channel == null) {
            call.reject("Wi-Fi Direct no esta disponible en este dispositivo.");
            return;
        }
        if (getPermissionState(permiso()) != PermissionState.GRANTED) {
            requestPermissionForAlias(permiso(), call, "permisoBusqueda");
            return;
        }
        buscar(call);
    }

    @PermissionCallback
    private void permisoBusqueda(PluginCall call) {
        if (getPermissionState(permiso()) == PermissionState.GRANTED) {
            buscar(call);
        } else {
            call.reject("Permite el acceso a dispositivos cercanos para continuar.");
        }
    }

    private void buscar(PluginCall call) {
        manager.discoverPeers(channel, new WifiP2pManager.ActionListener() {
            @Override
            public void onSuccess() {
                call.resolve();
            }

            @Override
            public void onFailure(int reason) {
                call.reject("Android no pudo iniciar la busqueda. Codigo: " + reason);
            }
        });
    }

    @PluginMethod
    public void listarDispositivos(PluginCall call) {
        if (manager == null || channel == null ||
            getPermissionState(permiso()) != PermissionState.GRANTED) {
            call.reject("Primero inicia la busqueda de dispositivos.");
            return;
        }

        manager.requestPeers(channel, peers -> {
            JSArray dispositivos = new JSArray();
            for (WifiP2pDevice peer : peers.getDeviceList()) {
                JSObject dispositivo = new JSObject();
                dispositivo.put("nombre", peer.deviceName);
                dispositivo.put("direccion", peer.deviceAddress);
                dispositivos.put(dispositivo);
            }
            JSObject resultado = new JSObject();
            resultado.put("dispositivos", dispositivos);
            call.resolve(resultado);
        });
    }
}
