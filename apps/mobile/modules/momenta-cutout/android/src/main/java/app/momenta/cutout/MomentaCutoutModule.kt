package app.momenta.cutout

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Rect
import android.media.ExifInterface
import android.net.Uri
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.common.moduleinstall.ModuleInstall
import com.google.android.gms.common.moduleinstall.ModuleInstallRequest
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.segmentation.subject.SubjectSegmentation
import com.google.mlkit.vision.segmentation.subject.SubjectSegmenterOptions
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.roundToInt
import kotlin.math.sin

/**
 * Fotoğraftaki kişiyi / nesneyi ayırır (ML Kit, cihazda). iOS'taki gibi aynı boyutta iki PNG yazar: düz ve beyaz
 * kenarlı (çıkartma).
 */
class MomentaCutoutModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("MomentaCutout")

    // Model Play Hizmetleri'yle gelir; Google hizmetleri olmayan cihazda düğme görünmez.
    Constant("supported") {
      GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context) == ConnectionResult.SUCCESS
    }

    AsyncFunction("cut") { input: String ->
      try {
        cut(Uri.parse(input))
      } catch (e: CodedException) {
        throw e
      } catch (e: Throwable) {
        throw CodedException("ERR_CUTOUT_FAILED", e.message ?: "Kesilemedi", e)
      }
    }
  }

  private fun cut(input: Uri): Map<String, Any> {
    val photo = load(input) ?: throw CodedException("ERR_CUTOUT_FAILED", "Fotoğraf okunamadı", null)
    val segmenter = SubjectSegmentation.getClient(SubjectSegmenterOptions.Builder().enableForegroundBitmap().build())
    val subject = try {
      val installer = ModuleInstall.getClient(context)
      if (!Tasks.await(installer.areModulesAvailable(segmenter), 10, TimeUnit.SECONDS).areModulesAvailable()) {
        // İndirme arkada sürer; kullanıcıdan birazdan yeniden denemesi istenir.
        installer.installModules(ModuleInstallRequest.newBuilder().addApi(segmenter).build())
        throw CodedException("ERR_CUTOUT_DOWNLOADING", "Model iniyor", null)
      }
      Tasks.await(segmenter.process(InputImage.fromBitmap(photo, 0)), 30, TimeUnit.SECONDS).foregroundBitmap
    } finally {
      segmenter.close()
    }
    val box = subject?.let { bounds(it) }
      ?: throw CodedException("ERR_CUTOUT_NO_SUBJECT", "Konu bulunamadı", null)

    val edge = max(4, (max(box.width(), box.height()) * 0.018f).roundToInt())
    val pad = edge + 2
    val cropped = Bitmap.createBitmap(subject, box.left, box.top, box.width(), box.height())
    val plain = Bitmap.createBitmap(box.width() + pad * 2, box.height() + pad * 2, Bitmap.Config.ARGB_8888)
    Canvas(plain).drawBitmap(cropped, pad.toFloat(), pad.toFloat(), null)

    val sticker = Bitmap.createBitmap(plain.width, plain.height, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(sticker)
    val white = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE }
    val shape = cropped.extractAlpha()
    // Kenar: beyaz gölgeyi çember boyunca kaydırarak çiz (dıştan içe iki tur, arada boşluk kalmasın).
    for (radius in listOf(edge.toFloat(), edge / 2f)) {
      for (i in 0 until 32) {
        val angle = 2 * Math.PI * i / 32
        canvas.drawBitmap(
          shape,
          pad + radius * cos(angle).toFloat(),
          pad + radius * sin(angle).toFloat(),
          white
        )
      }
    }
    canvas.drawBitmap(plain, 0f, 0f, null)

    val name = "cutout-${UUID.randomUUID()}"
    return mapOf(
      "plain" to save(plain, "$name.p.png"),
      "outlined" to save(sticker, "$name.o.png"),
      "width" to plain.width,
      "height" to plain.height
    )
  }

  private fun save(bitmap: Bitmap, name: String): String {
    val file = File(context.cacheDir, name)
    file.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    return Uri.fromFile(file).toString()
  }

  /** Fotoğrafı en fazla MAX_SIDE piksele küçültüp doğru yönde açar. */
  private fun load(uri: Uri): Bitmap? {
    val resolver = context.contentResolver
    val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, size) }
    val longest = max(size.outWidth, size.outHeight)
    if (longest <= 0) return null
    var sample = 1
    while (longest / (sample * 2) >= MAX_SIDE) sample *= 2
    val options = BitmapFactory.Options().apply { inSampleSize = sample }
    val raw = resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, options) } ?: return null

    val orientation = resolver.openInputStream(uri)?.use {
      ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
    }
    val matrix = Matrix()
    when (orientation) {
      ExifInterface.ORIENTATION_ROTATE_90 -> matrix.postRotate(90f)
      ExifInterface.ORIENTATION_ROTATE_180 -> matrix.postRotate(180f)
      ExifInterface.ORIENTATION_ROTATE_270 -> matrix.postRotate(270f)
      ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> matrix.postScale(-1f, 1f)
      ExifInterface.ORIENTATION_FLIP_VERTICAL -> matrix.postScale(1f, -1f)
      ExifInterface.ORIENTATION_TRANSPOSE -> { matrix.postRotate(90f); matrix.postScale(-1f, 1f) }
      ExifInterface.ORIENTATION_TRANSVERSE -> { matrix.postRotate(270f); matrix.postScale(-1f, 1f) }
    }
    val scale = MAX_SIDE.toFloat() / max(raw.width, raw.height)
    if (scale < 1f) matrix.postScale(scale, scale)
    return Bitmap.createBitmap(raw, 0, 0, raw.width, raw.height, matrix, true)
  }

  /** Saydam olmayan alanın sınırları; neredeyse boşsa null. */
  private fun bounds(bitmap: Bitmap): Rect? {
    val w = bitmap.width
    val row = IntArray(w)
    var left = w
    var right = -1
    var top = -1
    var bottom = -1
    for (y in 0 until bitmap.height) {
      bitmap.getPixels(row, 0, w, 0, y, w, 1)
      for (x in 0 until w) {
        if (Color.alpha(row[x]) > 24) {
          if (x < left) left = x
          if (x > right) right = x
          if (top < 0) top = y
          bottom = y
        }
      }
    }
    if (right - left < 8 || bottom - top < 8) return null
    return Rect(left, top, right + 1, bottom + 1)
  }

  private companion object {
    const val MAX_SIDE = 1200
  }
}
