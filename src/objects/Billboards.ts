import * as THREE from "three";
import { World, resourceManager } from "../core";
import { createFloatingLabel } from "./Shapes";
import { BILLBOARDS_CONFIG } from "../config";

/**
 * 广告牌对象类
 * 负责创建和管理所有广告牌，包括杆、面板、文本平面和项目标签
 */
export class Billboards {
	/** 水平广告牌配置 */
	private static readonly HORIZONTAL_CONFIG = {
		poleSize: { x: 1, y: 5, z: 1 },
		signSize: { x: 30, y: 15, z: 1 },
		signOffsetY: 10,
	} as const;

	/** 垂直广告牌配置 */
	private static readonly VERTICAL_CONFIG = {
		poleSize: { x: 1, y: 2.5, z: 1 },
		signSize: { x: 15, y: 20, z: 1 },
		signOffsetY: 11.25,
	} as const;

	/** 边框颜色 */
	private static readonly BORDER_COLOR = 0x000000;

	/** 木材纹理路径 */
	private static readonly WOOD_TEXTURE = `billboard-wood.webp`;

	/** World 实例 */
	private world: World;
	/** 广告牌列表 */
	private billboards: BillboardItem[] = [];
	/** PROJECTS 文本标签 */
	private projectsLabel!: THREE.Mesh;
	/** 视频元素数组，用于后续清理 */
	private videos: HTMLVideoElement[] = [];

	constructor(world: World) {
		this.world = world;
		this.init();
	}

	/**
	 * 将创建的对象添加到 World 场景中
	 * 包括所有广告牌对象和 PROJECTS 标签
	 */
	public addWorld(): void {
		for (const billboard of this.billboards) {
			this.addBillboardToScene(billboard);
			this.registerBillboardPhysics(billboard);
		}
		this.world.scene.add(this.projectsLabel);
	}

	/**
	 * 初始化广告牌
	 * 根据配置创建所有广告牌对象和 PROJECTS 标签
	 */
	private init(): void {
		const borderColor = Billboards.BORDER_COLOR;

		for (const itemConfig of BILLBOARDS_CONFIG.billboards) {
			const { position, texture, videoUrl, url, type = "horizontal", rotation = 0 } = itemConfig;
			const { x, y, z } = position;

			const config = type === "vertical" ? Billboards.VERTICAL_CONFIG : Billboards.HORIZONTAL_CONFIG;

			const pole = this.createBillboardPole({ x, y, z }, config.poleSize, rotation);

			const sign = this.createBillboardSign({
				position: { x, y: y + config.signOffsetY, z },
				size: config.signSize,
				rotation,
				texture,
				videoUrl,
				borderColor,
				url,
			});

			// 使用 createFloatingLabel 替换 createTexturedPlane
			const font = resourceManager.getFont()!;
			const textPlane = createFloatingLabel({
				font,
				position: itemConfig.textPlane.position,
				text: itemConfig.textPlane.text,
				size: 1.2,
				color: 0xffffff,
				rotateX: true,
			});

			this.billboards.push({
				pole,
				sign,
				textPlane,
				itemConfig,
			});
		}

		this.projectsLabel = this.createProjectsLabel();
	}

	/**
	 * 创建广告牌杆
	 * @param position 位置坐标
	 * @param size 尺寸
	 * @param rotation 旋转角度（绕 Y 轴）
	 * @returns 广告牌杆网格对象
	 */
	private createBillboardPole(position: { x: number; y: number; z: number }, size: { x: number; y: number; z: number }, rotation: number): THREE.Mesh {
		const mesh = new THREE.Mesh(
			new THREE.BoxBufferGeometry(size.x, size.y, size.z),
			new THREE.MeshStandardMaterial({
				map: resourceManager.loadTexture(Billboards.WOOD_TEXTURE),
			})
		);

		mesh.position.set(position.x, position.y, position.z);
		mesh.rotation.y = rotation;
		mesh.castShadow = true;
		mesh.receiveShadow = true;

		return mesh;
	}

	/**
	 * 创建广告牌面板
	 * @param options 配置选项
	 * @returns 广告牌面板网格对象
	 */
	private createBillboardSign(options: {
		position: { x: number; y: number; z: number };
		size: { x: number; y: number; z: number };
		rotation: number;
		texture: string;
		videoUrl?: string;
		autoplay?: boolean;
		loop?: boolean;
		borderColor: number;
		url: string;
	}): THREE.Mesh {
		const { position, size, rotation, texture, videoUrl, autoplay = true, loop = true, borderColor, url } = options;

		const borderMaterial = new THREE.MeshBasicMaterial({ color: borderColor });
		borderMaterial.color.convertSRGBToLinear();

		let signMaterial: THREE.Material;

		if (videoUrl) {
			// 创建视频元素
			const video = document.createElement('video');
			video.src = videoUrl;
			video.autoplay = false; // 先设置为false，稍后手动触发
			video.loop = loop;
			video.muted = true; // 视频必须静音才能自动播放（浏览器策略）
			video.crossOrigin = 'anonymous'; // 处理跨域视频
			video.playsInline = true; // 允许内联播放
			video.style.display = 'none'; // 隐藏视频元素

			// 将视频元素添加到DOM中
			document.body.appendChild(video);

			// 保存视频元素引用，用于后续清理
			this.videos.push(video);

			// 创建视频纹理
			const videoTexture = new THREE.VideoTexture(video);
			videoTexture.minFilter = THREE.LinearFilter;
			videoTexture.magFilter = THREE.LinearFilter;
			videoTexture.format = THREE.RGBFormat;

			signMaterial = new THREE.MeshBasicMaterial({ map: videoTexture });

			// 视频加载完成后手动触发播放
			video.addEventListener('loadedmetadata', () => {
				if (autoplay) {
					video.play().catch(error => {
						console.warn('Video autoplay failed:', error);
						// 尝试用户交互后播放
						document.addEventListener('click', () => {
							video.play().catch(err => {
								console.warn('Video play after click failed:', err);
							});
						}, { once: true });
					});
				}
			});

			// 视频加载失败时的处理
			video.addEventListener('error', () => {
				console.error('Video loading error:', videoUrl);
			});
		} else {
			// 原有的图片纹理逻辑
			signMaterial = new THREE.MeshBasicMaterial({ map: resourceManager.loadTexture(texture) });
		}

		// 六面材质数组：[左, 右, 上, 下, 前, 后]
		const materials = [borderMaterial, borderMaterial, borderMaterial, borderMaterial, signMaterial, borderMaterial];

		const mesh = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), materials);

		mesh.position.set(position.x, position.y, position.z);
		mesh.rotation.y = rotation;
		mesh.castShadow = true;
		mesh.receiveShadow = true;
		mesh.userData = { URL: url };

		return mesh;
	}



	/**
	 * 创建 "PROJECTS" 文本标签
	 * 基于第二个广告牌的文本平面位置
	 * @returns PROJECTS 文本标签网格对象
	 */
	private createProjectsLabel(): THREE.Mesh {
		const secondBillboardTextPlane = BILLBOARDS_CONFIG.billboards[1].textPlane;
		const font = resourceManager.getFont()!;
		const { text, size, positionOffset, rotateX } = BILLBOARDS_CONFIG.projectsLabel;
		return createFloatingLabel({
			font,
			position: {
				x: secondBillboardTextPlane.position.x + positionOffset.x,
				y: positionOffset.y,
				z: secondBillboardTextPlane.position.z + positionOffset.z,
			},
			text,
			size,
			rotateX,
			color: 0xffffff,
		});
	}

	/**
	 * 将广告牌对象添加到场景
	 * @param billboard 广告牌项
	 */
	private addBillboardToScene(billboard: BillboardItem): void {
		const { pole, sign, textPlane } = billboard;
		this.world.scene.add(pole, sign, textPlane);
		this.world.cursorHoverObjects.push(sign);
	}

	/**
	 * 为广告牌注册物理属性
	 * @param billboard 广告牌项
	 */
	private registerBillboardPhysics(billboard: BillboardItem): void {
		const config = billboard.itemConfig.type === "vertical" ? Billboards.VERTICAL_CONFIG : Billboards.HORIZONTAL_CONFIG;

		// 为广告牌杆添加物理属性
		this.world.physicsEngine.addRigidPhysics(billboard.pole, {
			scale: config.poleSize,
		});

		// 仅为垂直类型的广告牌面板添加物理属性
		if (billboard.itemConfig.type === "vertical") {
			const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), billboard.itemConfig.rotation);
			this.world.physicsEngine.addRigidPhysics(billboard.sign, {
				scale: config.signSize,
				quat: { x: quat.x, y: quat.y, z: quat.z, w: quat.w },
			});
		}
	}

	/**
	 * 清理资源
	 * 停止所有视频播放并清理视频元素
	 */
	public dispose(): void {
		// 停止所有视频并从DOM中移除
		this.videos.forEach(video => {
			if (!video.paused) {
				video.pause();
			}
			video.src = ''; // 清空视频源
			video.removeAttribute('src'); // 移除视频源属性
			// 从DOM中移除视频元素
			if (video.parentNode) {
				video.parentNode.removeChild(video);
			}
		});
		this.videos = [];
	}
}
