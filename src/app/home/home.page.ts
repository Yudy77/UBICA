import { Motion } from '@capacitor/motion';
import type { PluginListenerHandle } from '@capacitor/core';
import * as L from 'leaflet';
import { Geolocation, type Position } from '@capacitor/geolocation';
import { wifiOutline, locationOutline } from 'ionicons/icons';
import { RegistrosService } from '../registros.service';
import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';

import {
  IonHeader,
  IonToolbar,
  IonTitle,
  IonContent
} from '@ionic/angular';

import { IonCard } from '@ionic/angular/ion-card';
import { IonCardContent } from '@ionic/angular/ion-card-content';
import { IonList } from '@ionic/angular/ion-list';
import { IonItem } from '@ionic/angular/ion-item';
import { IonItemSliding } from '@ionic/angular/ion-item-sliding';
import { IonItemOptions } from '@ionic/angular/ion-item-options';
import { IonItemOption } from '@ionic/angular/ion-item-option';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonMenuButton } from '@ionic/angular/ion-menu-button';
import { IonRefresher } from '@ionic/angular/ion-refresher';
import { IonRefresherContent } from '@ionic/angular/ion-refresher-content';
import { IonFab } from '@ionic/angular/ion-fab';
import { IonFabButton } from '@ionic/angular/ion-fab-button';

import { addIcons } from 'ionicons';
import {
  trash,
  cubeOutline,
  documentTextOutline,
  addOutline,
  searchOutline,
  keyOutline,
  notificationsOutline
} from 'ionicons/icons';

import { registerPlugin } from '@capacitor/core';

const ubicaWifiDirect = registerPlugin<{
  iniciarBusqueda(): Promise<void>;
  listarDispositivos(): Promise<{
    dispositivos: { nombre: string; direccion: string }[];
  }>;
}>('UbicaWifiDirect');

@Component({
  selector: 'app-home',
  standalone: true,
  templateUrl: 'home.page.html',
  styleUrls: ['home.page.scss'],
  imports: [
    CommonModule,
    RouterLink,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonCard,
    IonCardContent,
    IonList,
    IonItem,
    IonItemSliding,
    IonItemOptions,
    IonItemOption,
    IonLabel,
    IonIcon,
    IonButtons,
    IonMenuButton,
    IonRefresher,
    IonRefresherContent,
    IonFab,
    IonFabButton
  ],
})
export class HomePage {

  private readonly estadoWifiDirect = signal('');

  get mensajeWifiDirect(): string {
    return this.estadoWifiDirect();
  }

  set mensajeWifiDirect(mensaje: string) {
    this.estadoWifiDirect.set(mensaje);
  }

  private esperarWifiDirect<T>(operacion: Promise<T>, mensaje: string): Promise<T> {
    let temporizador: ReturnType<typeof setTimeout>;
    const limite = new Promise<never>((_, rechazar) => {
      temporizador = setTimeout(() => rechazar(new Error(mensaje)), 3500);
    });

    return Promise.race([operacion, limite]).finally(() => clearTimeout(temporizador));
  }

  readonly posicionActual = signal<Position | null>(null);
  readonly buscandoUbicacion = signal(false);
  readonly mensajeUbicacion = signal('');

  private mapaUbicacion?: L.Map;
  private marcadorUbicacion?: L.CircleMarker;

  readonly radioZona = 200;
  readonly distanciaZona = signal<number | null>(null);
  private readonly centroZona: L.LatLngTuple = [37.421998, -122.084000];
  private circuloZona?: L.Circle;

  private actualizarGeocerca(posicion: { latitude: number; longitude: number }) {
    const mapa = this.mapaUbicacion;
    if (!mapa) return;

    const [latitudCentro, longitudCentro] = this.centroZona;
    const aRadianes = Math.PI / 180;
    const diferenciaLatitud = (posicion.latitude - latitudCentro) * aRadianes;
    const diferenciaLongitud = (posicion.longitude - longitudCentro) * aRadianes;

    const haversine = Math.sin(diferenciaLatitud / 2) ** 2
      + Math.cos(latitudCentro * aRadianes)
      * Math.cos(posicion.latitude * aRadianes)
      * Math.sin(diferenciaLongitud / 2) ** 2;

    const distancia = 2 * 6371000 * Math.asin(Math.sqrt(Math.min(1, haversine)));
    const anterior = this.distanciaZona();
    const dentro = distancia <= this.radioZona;
    const color = dentro ? '#137557' : '#ad3c27';

    this.distanciaZona.set(distancia);

    this.circuloZona ??= L.circle(this.centroZona, {
      radius: this.radioZona,
      weight: 2,
      fillOpacity: 0.15,
      interactive: false
    }).addTo(mapa);

    this.circuloZona.setStyle({ color, fillColor: color });
    this.marcadorUbicacion?.bringToFront();

    if (anterior === null || (anterior <= this.radioZona) !== dentro) {
      const limites = this.circuloZona.getBounds();
      limites.extend([posicion.latitude, posicion.longitude]);
      mapa.fitBounds(limites, { padding: [18, 18], maxZoom: 16 });
    }
  }

  private mostrarMapaUbicacion(posicion: { latitude: number; longitude: number }) {
    const punto: L.LatLngTuple = [posicion.latitude, posicion.longitude];

    if (this.mapaUbicacion) {
      this.marcadorUbicacion?.setLatLng(punto);
      this.mapaUbicacion.panTo(punto);
      return;
    }

    const mapa = L.map('ubica-mapa').setView(punto, 16);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(mapa);

    this.marcadorUbicacion = L.circleMarker(punto, {
      radius: 9,
      color: 'white',
      weight: 3,
      fillColor: '#6236b4',
      fillOpacity: 1
    }).addTo(mapa).bindPopup('Mi ubicación');

    this.mapaUbicacion = mapa;
  }

  ngOnDestroy() {
    void this.detenerRastreo().catch(console.warn);
    void this.detenerAcelerometro().catch(console.warn);
    this.mapaUbicacion?.remove();
  }

  readonly rastreoActivo = signal(false);
  readonly cambiandoRastreo = signal(false);
  readonly lecturasRastreo = signal(0);
  private idRastreo?: string;

  async alternarRastreo() {
    if (this.cambiandoRastreo()) return;

    this.cambiandoRastreo.set(true);
    try {
      if (this.rastreoActivo()) {
        await this.detenerRastreo();
        return;
      }

      await this.obtenerUbicacion();
      if (!this.posicionActual()) return;

      this.lecturasRastreo.set(0);
      this.rastreoActivo.set(true);

      const id = await Geolocation.watchPosition(
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
        (posicion, error) => {
          if (!this.rastreoActivo()) return;

          if (error || !posicion) {
            this.mensajeUbicacion.set('El rastreo no pudo actualizar tu ubicación. Comprueba el permiso y la señal.');
            return;
          }

          this.mensajeUbicacion.set('');
          this.posicionActual.set(posicion);
          this.mostrarMapaUbicacion(posicion.coords);
          this.actualizarGeocerca(posicion.coords);
          this.lecturasRastreo.update(total => total + 1);
        }
      );

      if (this.rastreoActivo()) {
        this.idRastreo = id;
      } else {
        await Geolocation.clearWatch({ id });
      }
    } catch {
      this.rastreoActivo.set(false);
      this.mensajeUbicacion.set('No se pudo completar el cambio de rastreo. Vuelve a intentarlo.');
    } finally {
      this.cambiandoRastreo.set(false);
    }
  }

  private async detenerRastreo() {
    const id = this.idRastreo;
    this.rastreoActivo.set(false);
    this.idRastreo = undefined;

    if (id) {
      await Geolocation.clearWatch({ id });
    }
  }

  readonly acelerometroActivo = signal(false);
  readonly cambiandoAcelerometro = signal(false);
  readonly lecturaAcelerometro = signal<{ x: number; y: number; z: number } | null>(null);
  readonly mensajeAcelerometro = signal('');
  private escuchaAcelerometro?: PluginListenerHandle;

  async alternarAcelerometro() {
    if (this.cambiandoAcelerometro()) return;

    this.cambiandoAcelerometro.set(true);
    this.mensajeAcelerometro.set('');

    try {
      if (this.acelerometroActivo()) {
        await this.detenerAcelerometro();
        return;
      }

      this.lecturaAcelerometro.set(null);
      this.acelerometroActivo.set(true);

      const escucha = await Motion.addListener('accel', evento => {
        if (!this.acelerometroActivo()) return;

        const valores = evento.accelerationIncludingGravity;
        if (!valores) return;

        const { x, y, z } = valores;
        if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
          this.lecturaAcelerometro.set({ x, y, z });
        }
      });

      if (this.acelerometroActivo()) {
        this.escuchaAcelerometro = escucha;
      } else {
        await escucha.remove();
      }
    } catch {
      this.acelerometroActivo.set(false);
      this.mensajeAcelerometro.set('No se pudo completar la medición. Vuelve a intentarlo.');
    } finally {
      this.cambiandoAcelerometro.set(false);
    }
  }

  private async detenerAcelerometro() {
    this.acelerometroActivo.set(false);
    const escucha = this.escuchaAcelerometro;
    if (escucha) {
      await escucha.remove();
      this.escuchaAcelerometro = undefined;
    }
  }

  async obtenerUbicacion() {
    if (this.buscandoUbicacion()) return;

    this.buscandoUbicacion.set(true);
    this.mensajeUbicacion.set('');
    this.posicionActual.set(null);

    try {
      let permisos = await Geolocation.checkPermissions();

      if (permisos.location !== 'granted' && permisos.coarseLocation !== 'granted') {
        permisos = await Geolocation.requestPermissions();
      }

      if (permisos.location !== 'granted' && permisos.coarseLocation !== 'granted') {
        this.mensajeUbicacion.set('Permiso de ubicación denegado. Puedes habilitarlo en los ajustes de Android.');
        return;
      }

      const posicion = await Geolocation.getCurrentPosition({
        enableHighAccuracy: permisos.location === 'granted',
        timeout: 15000,
        maximumAge: 0
      });

      this.posicionActual.set(posicion);
      this.mostrarMapaUbicacion(posicion.coords);
      this.actualizarGeocerca(posicion.coords);
    } catch (error) {
      const codigo = (error as { code?: string } | null)?.code;

      switch (codigo) {
        case 'OS-PLUG-GLOC-0003':
          this.mensajeUbicacion.set('Permiso de ubicación denegado. Puedes habilitarlo en los ajustes de Android.');
          break;
        case 'OS-PLUG-GLOC-0007':
          this.mensajeUbicacion.set('La ubicación está desactivada. Actívala en Android y vuelve a intentarlo.');
          break;
        default:
          this.mensajeUbicacion.set('No se pudo obtener la ubicación. Prueba en un lugar con mejor señal y vuelve a intentarlo.');
      }
    } finally {
      this.buscandoUbicacion.set(false);
    }
  }

  async buscarWifiDirect() {
    this.mensajeWifiDirect = 'Buscando dispositivos cercanos...';
    try {
      await this.esperarWifiDirect(ubicaWifiDirect.iniciarBusqueda(), 'Android no respondió al iniciar la búsqueda.');
      await new Promise<void>(resolve => setTimeout(resolve, 5000));
      const { dispositivos } = await this.esperarWifiDirect(ubicaWifiDirect.listarDispositivos(), 'Android inició la búsqueda, pero no devolvió la lista.');

      this.mensajeWifiDirect = dispositivos.length
        ? dispositivos.map(dispositivo => dispositivo.nombre || dispositivo.direccion).join(', ')
        : 'No se encontraron dispositivos. Puedes intentar de nuevo.';
    } catch (error) {
      this.mensajeWifiDirect = error instanceof Error
        ? error.message
        : 'No se pudo buscar por Wi-Fi Direct.';
    }
  }
  temporizador: ReturnType<typeof setTimeout> | null = null;
  registroSeleccionado: any = null;
  menuContextual = false;
  inicioX = 0;
  inicioY = 0;

  iniciarPulsacion(event: PointerEvent, registro: any) {
    this.cancelarPulsacion();
    this.inicioX = event.clientX;
    this.inicioY = event.clientY;

    this.temporizador = setTimeout(() => {
      this.registroSeleccionado = registro;
      this.menuContextual = true;
    }, 800);
  }

  detectarMovimiento(event: PointerEvent) {
    if (Math.abs(event.clientX - this.inicioX) > 10 ||
        Math.abs(event.clientY - this.inicioY) > 10) {
      this.cancelarPulsacion();
    }
  }

  cancelarPulsacion() {
    if (this.temporizador !== null) {
      clearTimeout(this.temporizador);
      this.temporizador = null;
    }
  }

  cerrarMenu() {
    this.menuContextual = false;
  }

  registros = [
    {
      id: 1,
      nombre: 'Llaves',
      tipo: 'Objeto',
      ubicacion: 'Escritorio, gaveta superior',
      icono: 'key-outline'
    },
    {
      id: 2,
      nombre: 'Contrato',
      tipo: 'Documento',
      ubicacion: 'Oficina, carpeta azul',
      icono: 'document-text-outline'
    }
  ];

  constructor(private registrosService: RegistrosService) {
    addIcons({ wifiOutline, locationOutline });
    addIcons({
      trash,
      cubeOutline,
      documentTextOutline,
      addOutline,
      searchOutline,
      keyOutline,
      notificationsOutline
    });
  }

  ngOnInit() {
    this.cargarRegistros();
  }

  ionViewWillEnter() {
    this.cargarRegistros();
  }

  async cargarRegistros() {
    this.registros = await this.registrosService.actualizar(
      registros => registros,
      this.registros
    );
  }

  async eliminar(id: number) {
    this.registros = await this.registrosService.actualizar(
      registros => registros.filter(registro => registro.id !== id)
    );
  }

  refrescar(event: CustomEvent) {
    setTimeout(() => {
      this.cargarRegistros();
      event.detail.complete();
    }, 800);
  }
}


